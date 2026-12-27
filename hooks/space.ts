/**
 * 圓頂外面的星空：深藍到黑的底、右上角的銀河、三層遠近不同的星星。
 * 他朝著鏡頭飛，我們從正面看他，所以他背後的星星是往遠方退：
 * 全部朝他頭後面那一點收過去，越遠越小、越淡。行星和月亮是另外貼上的圖。
 */

/** 星星退去的那一點，在他的頭後面。 */
const FAR = { x: 300, y: 95 }

/** 固定種子的亂數：每次打開都是同一片星空。 */
const dice = (seed: number) => {
  let at = seed

  return (low = 0, high = 1): number => {
    at = (at + 0x6d2b79f5) | 0
    let n = Math.imul(at ^ (at >>> 15), 1 | at)
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n

    return low + (((n ^ (n >>> 14)) >>> 0) / 4294967296) * (high - low)
  }
}

type Spot = readonly [number, number]

const short = (n: number): string => String(Number(n.toFixed(1))).replace(/^(-?)0\./, '$1.')

/** 一堆點寫成一條路徑：長度 0 的線配圓頭，就是一顆圓點，一顆只要八個字。 */
const dots = (spots: readonly Spot[], write: (n: number) => string = short): string =>
  spots.map(([x, y]) => `M${write(x)} ${write(y)}h0`).join('')

const whole = (n: number): string => String(Math.round(n))

/** 行星和月亮的位置留空，不要有星星從旁邊冒出來搶：行星在左肋和頭之間，月亮在頭和右肋之間。 */
const isCalm = ([x, y]: Spot): boolean => Math.hypot(x - 158, y - 44) < 52 || Math.hypot(x - 446, y - 32) < 23

/** 被頭擋住的地方不用畫。 */
const isHidden = ([x, y]: Spot): boolean => Math.abs(x - FAR.x) < 78 && y > 12

/** 從 make 裡挑出 count 個合格的點。 */
const pick = (count: number, make: () => Spot, isBad: (spot: Spot) => boolean): Spot[] => {
  const kept: Spot[] = []
  while (kept.length < count) {
    const one = make()
    if (!isBad(one)) kept.push(one)
  }

  return kept
}

// ---- 最遠的一層：不會動，只會閃 ----

const roll = dice(11)
const anywhere = (): Spot => [roll(0, 600), roll(0, 166)]
const isTaken = (spot: Spot): boolean => isCalm(spot) || isHidden(spot)
const blinks = [24, 17, 9].map(count => dots(pick(count, anywhere, isTaken), whole))

/**
 * 星塵：幾百顆小點，一顆一顆寫太長，改成幾條橫過畫面的直線配上長短不一的虛線，
 * 每一段虛線長度都是 0，配圓頭就只剩一顆顆的點。
 */
const dust = (seed: number, lines: number, gap: number, line: (roll: ReturnType<typeof dice>) => readonly [Spot, Spot]): string => {
  const own = dice(seed)
  const path = Array.from({ length: lines }, () => line(own).map(([x, y]) => `${whole(x)} ${whole(y)}`).join('L')).join('M')
  const gaps = Array.from({ length: 13 }, () => `0 ${whole(gap * (0.25 + 1.9 * own() ** 1.6))}`).join(' ')

  return `stroke-dasharray="${gaps}" d="M${path}"`
}

const faint = dust(31, 46, 19, own => [[own(-90, 40), own(-160, 330)], [own(560, 690), own(-160, 330)]])

/** 幾顆特別亮的，帶一圈光暈和很細的星芒：位置、大小。都放在肋條之間看得到的空窗。 */
const GLINTS = [
  [404, 44, 0.8],
  [73, 96, 0.8],
  [216, 60, 0.6],
  [560, 88, 0.9],
  [22, 40, 0.6],
  [581, 34, 0.6],
  [483, 84, 0.5],
] as const

// ---- 銀河：右上角斜斜的一條 ----

/** 沿著銀河走 t，離中線 off（往下是正的）。 */
const along = (t: number, off: number): Spot => [372 + t * 212 + off * 0.48, 110 - t * 116 + off * 0.88]

/** 兩團最亮的雲在哪裡：一團在右肋左邊、一團在右肋和圓頂邊框之間，月亮在上面，隔著一段暗的。 */
const HEARTS = [0.41, 0.7] as const

/** 一團一團的雲氣，擠在兩團亮的附近；long 是順著銀河散多開，wide 是離中線多遠，at 是整批往上或往下挪。 */
const clumps = (seed: number, count: number, long: number, wide: number, at = 0): string => {
  const own = dice(seed)
  const bell = () => (own(-1) + own(-1) + own(-1)) / 1.7

  return dots(Array.from({ length: count }, (_, i) => along((HEARTS[i % 2] ?? 0) + bell() * long, at + bell() * wide)), whole)
}

/** 一絲一絲的雲氣：順著銀河走，左右亂晃，糊開以後就是撕碎的邊。 */
const wisps = (seed: number, lines: number, wide: number, at = 0): string => {
  const own = dice(seed)

  return `M${Array.from({ length: lines }, () => {
    const from = own(-0.05, 0.6)
    const off = at + own(-wide, wide)

    return Array.from({ length: 10 }, (_, i) => along(from + i * 0.05 + own(-0.02, 0.02), off + own(-1) * wide * 0.7).map(whole).join(' ')).join(' ')
  }).join('M')}`
}

/** 銀河裡的星塵，越靠中線越密。 */
const grains = (seed: number, lines: number, gap: number, wide: number): string =>
  dust(seed, lines, gap, own => {
    const off = () => (own(-1) + own(-1)) * wide

    return [along(own(-0.15, 0.2), off()), along(own(0.8, 1.15), off())]
  })

/** 由外到內：藍紫的霧、鐵鏽、暖白的亮團、下緣的藍白，再壓上會分岔的黑色塵埃，最後是亮團中心和星塵。 */
const milky = [
  `<g transform="translate(478 52)rotate(-28.7)"><ellipse rx="165" ry="40" fill="url(#yh)"/>${HEARTS.map(t => `<ellipse cx="${whole((t - 0.5) * 242)}" cy="2" rx="46" ry="19" fill="url(#yk)"/>`).join('')}</g><g stroke-linejoin="round" filter="url(#yb)">`,
  `<path stroke="#7d7cc0" stroke-width="13" stroke-opacity=".13" d="${clumps(4, 25, 0.2, 13)}"/>`,
  `<path stroke="#b8705c" stroke-width="7" stroke-opacity=".3" d="${clumps(5, 30, 0.16, 10, -1)}"/>`,
  `<path stroke="#ffc49a" stroke-width="4" stroke-opacity=".5" d="${clumps(6, 30, 0.13, 7, 1)}"/>`,
  `<path stroke="#b4ceff" stroke-width="4" stroke-opacity=".45" d="${clumps(7, 18, 0.12, 4, 9)}"/>`,
  `<path stroke="#080710" stroke-width="2.8" stroke-opacity=".72" d="${wisps(12, 4, 4, -2)}"/>`,
  `<path stroke="#ffeacf" stroke-width="3" stroke-opacity=".8" d="${clumps(9, 18, 0.07, 3, 3)}"/></g>`,
  `<path stroke="#ffeedd" stroke-width=".5" stroke-opacity=".8" ${grains(8, 26, 8, 10)}/><path stroke="#d5e2ff" stroke-width=".9" stroke-opacity=".85" ${grains(13, 9, 26, 11)}/>`,
].join('')

// ---- 會退去的兩層 ----

/** 以退去的那一點為中心，散在畫面內外的星星。 */
const around = (seed: number, count: number): Spot[] => {
  const own = dice(seed)

  return pick(count, () => [own(-380, 380), own(-150, 130)], ([x, y]) => Math.abs(x) < 80 && Math.abs(y) < 95)
}

/** 高速時的星星：朝遠方那頭亮、尾巴往外拉長變尖。 */
const streaks = (seed: number, count: number, long: number): string =>
  around(seed, count).map(([x, y]) => {
    const r = Math.hypot(x, y)
    const [a, b] = [-y / r, x / r]

    return `M${short(x + a / 2)} ${short(y + b / 2)}l${short(-a)} ${short(-b)}L${whole(x * long)} ${whole(y * long)}z`
  }).join('')

/** 同一批星星錯開三次時間、左右上下翻面，接起來就看不出重複。 */
const FLIPS = ['1', '-1 1', '1 -1'] as const

/** 兩種速度會疊在同一張圖裡，代號和動畫的名字要分開，不然後面的會蓋掉前面的。 */
const receding = (name: string, art: string, seconds: number): string =>
  `<g transform="translate(${FAR.x} ${FAR.y})">${FLIPS.map((flip, i) => {
    const late = ` style="animation-delay:-${short((seconds * i) / 3)}s"`

    return `<g class="ym y${name}"${late}>${i === 0 ? `<path id="y${name}" ${art}/>` : `<use href="#y${name}" transform="scale(${flip})"/>`}</g>`
  }).join('')}</g>`

/** 每一層退到看不見要幾秒：遠的慢、近的快。 */
const SECONDS = { cruise: [34, 17], warp: [2.4, 1.2] } as const

const layers = {
  cruise: [
    receding('cruise0', `stroke="#b9d0ff" stroke-width=".9" d="${dots(around(21, 60), whole)}"`, SECONDS.cruise[0]),
    receding('cruise1', `stroke="#fff" stroke-width="1.3" d="${dots(around(22, 26), whole)}"`, SECONDS.cruise[1]),
  ].join(''),
  warp: [
    receding('warp0', `fill="#9fc0ff" fill-opacity=".7" d="${streaks(21, 29, 1.16)}"`, SECONDS.warp[0]),
    receding('warp1', `fill="#fff" d="${streaks(22, 18, 1.42)}"`, SECONDS.warp[1]),
  ].join(''),
}

/** 圓頂外不會退去的部分：深空、銀河、遠處的星星。畫在 600x250 的畫面裡；只有上面 165 看得到，中間會被他的頭擋住。 */
export const space = [
  '<style>.ym{opacity:.4}@media (prefers-reduced-motion:no-preference){.yt{animation:yt 4.6s ease-in-out infinite}}@keyframes yt{50%{opacity:.5}}</style>',
  `<defs><linearGradient id="yg" x2="0" y2="1"><stop stop-color="#04060f"/><stop offset=".45" stop-color="#0a1430"/><stop offset=".7" stop-color="#0b1530"/></linearGradient>`,
  `<radialGradient id="yn"><stop stop-color="#3b5fae" stop-opacity=".27"/><stop offset="1" stop-color="#3b5fae" stop-opacity="0"/></radialGradient>`,
  `<radialGradient id="yh"><stop stop-color="#5c74b8" stop-opacity=".42"/><stop offset=".5" stop-color="#40558f" stop-opacity=".2"/><stop offset="1" stop-color="#40558f" stop-opacity="0"/></radialGradient>`,
  `<radialGradient id="yk"><stop stop-color="#e9a488" stop-opacity=".5"/><stop offset=".45" stop-color="#9a6474" stop-opacity=".24"/><stop offset="1" stop-color="#5a4a7c" stop-opacity="0"/></radialGradient>`,
  `<filter id="yb" x="-.1" y="-.1" width="1.2" height="1.2"><feGaussianBlur stdDeviation="2"/></filter>`,
  // 亮星：一圈光暈、一點白心，加上很細的星芒。
  `<radialGradient id="ye"><stop stop-color="#8fb6ff" stop-opacity=".85"/><stop offset=".4" stop-color="#5a88f0" stop-opacity=".25"/><stop offset="1" stop-color="#5a88f0" stop-opacity="0"/></radialGradient><g id="ys"><circle r="5" fill="url(#ye)"/><path fill="#cfe0ff" d="M0-7L.3 0 0 7-.3 0zM5 0L0 .3-5 0 0-.3z"/><circle r=".9" fill="#fff"/></g></defs>`,
  `<rect x="-40" y="-30" width="680" height="310" fill="url(#yg)"/><ellipse cx="480" cy="70" rx="190" ry="110" fill="url(#yn)"/><ellipse cx="150" cy="150" rx="230" ry="90" fill="url(#yn)"/>`,
  `<g fill="none" stroke-linecap="round">${milky}<path stroke="#a9bfea" stroke-width=".7" stroke-opacity=".6" ${faint}/>`,
  blinks.map((d, i) => `<path class="yt" style="animation-delay:-${short(i * 1.5)}s" stroke="${['#fff', '#bcd3ff', '#ffe2c0'][i] ?? '#fff'}" stroke-width="1.2" d="${d}"/>`).join(''),
  GLINTS.map(([x, y, size], i) => `<use class="yt" style="animation-delay:-${short(i * 0.8)}s" href="#ys" transform="translate(${x} ${y})scale(${size})"/>`).join(''),
  '</g>',
].join('')

/** 往後退的星星：cruise 慢慢飛，warp 加速拉成線。兩種可以疊在一起，用透明度切換。 */
export const stars = (speed: 'cruise' | 'warp'): string => {
  // 距離等速拉開，看起來的大小就是先快後慢地縮；這條曲線就是在模仿 1／距離。
  const runs = SECONDS[speed].map((s, i) => `.y${speed}${i}{animation:yr ${s}s cubic-bezier(.12,.62,.34,.88) infinite,yo ${s}s linear infinite}`).join('')

  return `<style>@media (prefers-reduced-motion:no-preference){${runs}}@keyframes yr{0%{transform:scale(2.6)}100%{transform:scale(.5)}}@keyframes yo{0%,100%{opacity:0}22%,55%{opacity:1}}</style><g fill="none" stroke-linecap="round">${layers[speed]}</g>`
}
