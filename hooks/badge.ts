import type { Film } from './robot'

/**
 * 40 像素的小頭像：輸入框上方的按鈕、「其他對話」清單都用它。
 * 一般螢幕上真的只有 40 個點，所以不縮小 3D 的全身照，另外用向量畫：一顆珊瑚色的圓頭和兩顆白眼睛，
 * 沒有框、沒有嘴巴，頭上也沒有東西。顏色是從 3D 動畫的頭上量來的：頭頂粉白、中間淡珊瑚、下巴蜜桃，
 * 只有淡淡的漸層。臉這麼淡，白眼睛要靠底下那圈珊瑚色的眼窩才看得清楚，所以眼窩不能拿掉。
 * 立體感全靠光影：左上主光、右下淡淡的暗面、頭頂一塊亮面。
 * （試過直接放 3D 算好的頭，縮到這麼小反光會變成雜點，所以用畫的。）
 * 底是透明的，放在什麼顏色上都融得進去。
 * 每種狀態前面都有鍵盤和兩隻手，差別在速度和眼睛：待命慢慢敲、做事瘋狂敲、在想眼睛轉圈、讀資料左右看；
 * 等你的時候舉手揮、右下角加一個紅色驚嘆號；睡著就完全不動。
 */

const EYE = '#fffaf2'

type Look = {
  /** 眼睛。 */
  face: string
  /** 動作：.e 是眼睛，.h 是整顆頭，.s 是轉圈的眼睛，.y 和 .z 是左右手，.j 和 .v 是兩個會亮的鍵。 */
  move?: string
  /** 左右手在哪裡；沒寫就放在鍵盤上，null 是不畫手。 */
  hands?: readonly [Point, Point] | null
  /** 蓋在最上面的東西。 */
  top?: string
}

type Point = readonly [number, number]

const BOTH = [13.4, 26.6] as const

/** 眼窩：比眼睛大一點的暗色，往左上偏，看起來才像嵌進去的。 */
const SOCKET = '#cc4416'

/** 兩隻發光的圓眼睛，左右對稱；look 是往哪裡看。 */
const eyes = (rx: number, ry: number, [x, y]: Point = [0, 0]): string =>
  `<g class="e">${BOTH.map(cx => `<ellipse cx="${cx + x - 0.3}" cy="${20 + y - 0.4}" rx="${rx + 0.7}" ry="${ry + 0.7}" fill="${SOCKET}" opacity=".55"/><ellipse cx="${cx + x}" cy="${20 + y}" rx="${rx}" ry="${ry}" fill="url(#w)"/>`).join('')}</g>`

/** 線條畫的眼睛：先畫一層暗的當凹痕，再畫亮的。 */
const lines = (width: number, ...paths: readonly string[]): string =>
  [`stroke="${SOCKET}" stroke-opacity=".5" stroke-width="${width + 1.3}" transform="translate(-.3 -.4)"`, `stroke="${EYE}" stroke-width="${width}"`]
    .map(paint => `<g fill="none" stroke-linecap="round" stroke-linejoin="round" ${paint}>${paths.map(d => `<path d="${d}"/>`).join('')}</g>`)
    .join('')

/** 瞇起來的眼睛：way 是負的往上彎（開心），正的往下彎（睡著）。 */
const arcs = (way: number, y = 21): string =>
  lines(2.8, ...BOTH.map(cx => `M${cx - 3.7} ${y}q3.7 ${way} 7.4 0`))

/** 半閉的眼睛：上半是眼皮，下半透出光。 */
const lids = BOTH.map(
  cx =>
    `<ellipse cx="${cx}" cy="20.5" rx="4.1" ry="4.5" fill="${SOCKET}" opacity=".5"/><path d="M${cx - 3.4} 20.8h6.8a3.4 3.6 0 0 1-6.8 0z" fill="url(#w)"/>`,
).join('')

/** 進行中：兩隻眼睛各轉一圈。 */
const rings = BOTH.map(
  cx =>
    `<circle cx="${cx - 0.2}" cy="19.7" r="5.4" fill="${SOCKET}" opacity=".5"/><g class="s" style="transform-origin:${cx}px 20px" fill="none" stroke="${EYE}" stroke-width="2.4" stroke-linecap="round"><circle cx="${cx}" cy="20" r="3.7" opacity=".2"/><path d="M${cx} 16.3a3.7 3.7 0 1 1-3.7 3.7"/></g>`,
).join('')

/**
 * 一格一格動：names 是哪些零件，seconds 是一輪幾秒，stops 是走到百分之幾變成什麼樣子。
 * 這顆小踢踢一直都在畫面上，每個對話一顆；用連續的動畫會一秒重畫 60 次，光這一顆就吃掉一個 CPU 核心的一到兩成（2026-12 實測）。
 * 40 像素的圖一秒換十來次就看起來在動，耗能只剩幾分之一。同一種狀態的零件盡量在同樣的時間點換。
 */
const tick = (names: string, seconds: number, stops: readonly (readonly [number, string])[], delay = 0, times = 'infinite'): string => {
  const [first = 'x'] = names.split(',')
  const id = `${first}${delay === 0 ? '' : 2}`

  return `${names.split(',').map(name => `.${name}`).join(',')}{animation:${id} ${seconds}s step-end ${times}${delay === 0 ? '' : ` -${delay}s`}}@keyframes ${id}{${stops.map(([at, look]) => `${at}%{${look}}`).join('')}100%{${stops[0]?.[1] ?? ''}}}`
}

const up = (y: number): string => `transform:translateY(${y}px)`
const over = (x: number): string => `transform:translateX(${x}px)`

const SPIN = tick('s', 0.96, Array.from({ length: 12 }, (_, i) => [Number(((i * 100) / 12).toFixed(2)), `transform:rotate(${i * 30}deg)`] as const))

/** 小幫手：兩顆小小的頭，趴在鍵盤上幫忙敲。 */
const mini = (cx: number, name: string): string =>
  `<g class="${name}"><circle cx="${cx}" cy="30.4" r="4.9" fill="url(#g)" stroke="#fff" stroke-width="1"/><ellipse cx="${cx - 1.4}" cy="27.6" rx="1.9" ry=".8" fill="#fff" opacity=".6"/>${[-1.7, 1.7].map(x => `<ellipse cx="${cx + x}" cy="30.7" rx="1" ry="1.6" fill="#fff"/>`).join('')}</g>`

/** 一隻手：小圓球加一圈暗邊，才不會跟臉糊在一起。 */
const hand = ([x, y]: Point, name: string): string =>
  `<g class="${name}"><circle cx="${x}" cy="${y}" r="4.2" fill="url(#g)" stroke="#d65a30" stroke-opacity=".7" stroke-width=".8"/><ellipse cx="${x - 1.1}" cy="${y - 1.6}" rx="1.6" ry=".8" fill="#fff" opacity=".75"/></g>`

/** 手放在鍵盤上的位置。 */
const KEYS = [[11.5, 31.6], [28.5, 31.6]] as const

/** 鍵盤：兩個珊瑚色的鍵在手敲下去的時候亮。 */
const KEYBOARD = [
  '<rect x="5" y="32.6" width="30" height="6.4" rx="2.2" fill="#2b2e35"/><rect x="6" y="32.6" width="28" height="1.1" rx=".55" fill="#fff" opacity=".25"/>',
  ...[7, 11.6, 16.2, 20.8, 25.4, 30].map((x, i) =>
    `<rect x="${x}" y="34.7" width="3.2" height="2.6" rx=".8" ${i === 1 ? 'class="j" fill="#ff7a50"' : i === 4 ? 'class="v" fill="#ff7a50"' : 'fill="#e9eef5"'}/>`,
  ),
].join('')

const BLINK = tick('e', 4.8, [[0, 'transform:none'], [94, 'transform:scaleY(.5)'], [95.5, 'transform:scaleY(.1)'], [98, 'transform:scaleY(.5)']])

/** 瘋狂敲：兩隻手輪流，一下 0.16 秒，敲下去的時候按鍵亮、頭跟著震。 */
const TAP = [[0, up(-3.6)], [25, up(-1.6)], [50, up(0)], [75, up(-1.8)]] as const
const KEY = [[0, 'opacity:.2'], [50, 'opacity:1'], [75, 'opacity:.45']] as const
const FAST = [
  tick('y', 0.32, TAP),
  tick('z', 0.32, TAP, 0.16),
  tick('j', 0.32, KEY),
  tick('v', 0.32, KEY, 0.16),
  tick('h', 0.32, [[0, up(0.8)], [25, up(0)], [50, up(0.8)], [75, up(0)]]),
].join('')

/** 慢慢敲：一隻手敲兩下，換另一隻，中間會停；round 是一輪幾秒。跟瘋狂敲差很多，才看得出有沒有在跑。 */
const slow = (round: number): string => {
  const hands = [[0, up(0)], [3, up(-1.5)], [6, up(-2.6)], [10, up(-1.2)], [12, up(0)], [15, up(-1.5)], [18, up(-2.6)], [22, up(-1.2)], [24, up(0)]] as const
  const keys = [[0, 'opacity:.35'], [12, 'opacity:1'], [15, 'opacity:.35'], [24, 'opacity:1'], [30, 'opacity:.35']] as const

  return tick('y', round, hands) + tick('z', round, hands, round / 2) + tick('j', round, keys) + tick('v', round, keys, round / 2)
}

/** 瘋狂打字時，眼睛在左右兩台裝置之間瞄。 */
const TYPING: Look = {
  face: eyes(2.6, 5),
  move: FAST + tick('e', 2.08, [[0, over(0)], [28, over(-1.4)], [32, over(-2.6)], [60, over(-0.8)], [64, over(1)], [68, over(2.6)], [92, over(1.2)]]),
}

const LOOKS: Readonly<Record<Film, Look>> = {
  idle: { face: eyes(2.6, 5), move: BLINK + slow(3.2) },
  tired: { face: lids, move: slow(6) },
  think: { face: rings, move: SPIN + slow(2) },
  type: TYPING,
  read: {
    face: eyes(2.8, 5),
    move: slow(3.2) + tick('e', 1.92, [-3, -2.8, -2, -0.8, 0.8, 2, 2.8, 3, 2.8, 2, 0.8, -0.8, -2, -2.8].map((x, i, all) => [Number(((i * 100) / all.length).toFixed(1)), over(x)] as const)),
  },
  write: TYPING,
  team: { face: rings, hands: null, top: mini(6.6, 'y') + mini(33.4, 'z'), move: SPIN + FAST },
  wait: {
    face: eyes(2.9, 5.6, [0, -1]),
    // 一隻手舉起來揮，另一隻停在鍵盤上。
    hands: [[6.4, 13], KEYS[0]],
    top: `<circle cx="32" cy="31.6" r="7" fill="url(#r)" stroke="#fff" stroke-width="1.2"/><path d="M32 28.2V32" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/><circle cx="32" cy="35.2" r="1.3" fill="#fff"/>`,
    move:
      tick('y', 0.64, [[0, 'transform:translate(-1.4px,1.2px)'], [12.5, 'transform:translate(-.6px,.3px)'], [25, 'transform:translate(.6px,-.9px)'], [37.5, 'transform:translate(1.4px,-1.6px)'], [50, 'transform:translate(1.6px,-1.8px)'], [62.5, 'transform:translate(.8px,-1px)'], [75, 'transform:translate(-.4px,.2px)'], [87.5, 'transform:translate(-1.2px,1px)']]) +
      tick('h', 1.28, [[0, 'transform:rotate(-2deg)'], [25, 'transform:none'], [50, 'transform:rotate(2deg)'], [75, 'transform:none']]),
  },
  done: {
    face: arcs(-8, 22),
    hands: [[5, 14], [35, 14]],
    move: tick('h,y,z', 0.64, [[0, up(0)], [12.5, up(-0.9)], [25, up(-1.5)], [37.5, up(-1.7)], [62.5, up(-1.5)], [75, up(-0.9)], [87.5, up(0)]], 0, '3'),
  },
  oops: {
    face: lines(3, 'M10.5 16.5l5.5 3.5-5.5 3.5', 'M29.5 16.5l-5.5 3.5 5.5 3.5'),
    // 兩隻手抱著臉。
    hands: [[5.6, 25], [34.4, 25]],
    // 搖頭幾下就停。
    move: tick('h,y,z', 0.32, [[0, over(-0.8)], [25, over(0)], [50, over(0.8)], [75, over(0)]], 0, '5'),
  },
  sleep: { face: `<g opacity=".85">${arcs(4.5, 20)}</g>` },
}

/** 頭形：左右對稱、稍微寬一點的圓，使用者看過六種臉型選的。 */
const HEAD = 'M20 3C30.8 3 38.6 10.4 38.6 20.4S30.8 37.4 20 37.4 1.4 30.4 1.4 20.4 9.2 3 20 3z'

/** g 是底色，t 是頭頂的粉白，l 是右下的暗面，s 是亮面，w 是眼睛，r 是驚嘆號。 */
const LIGHT = [
  '<defs><linearGradient id="g" x1=".42" y1="0" x2=".58" y2="1"><stop stop-color="#fdeee7"/><stop offset=".34" stop-color="#fbd2c3"/><stop offset=".64" stop-color="#f9b299"/><stop offset="1" stop-color="#f58c68"/></linearGradient>',
  '<linearGradient id="t" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".4"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/></linearGradient>',
  '<radialGradient id="l" cx=".36" cy=".3" r=".78"><stop offset=".7" stop-color="#e0542a" stop-opacity="0"/><stop offset="1" stop-color="#d2461c" stop-opacity=".42"/></radialGradient>',
  '<linearGradient id="s" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity=".12"/></linearGradient>',
  '<linearGradient id="w" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#ffeccb"/></linearGradient>',
  '<radialGradient id="r" cx=".38" cy=".28" r=".8"><stop stop-color="#ff7a70"/><stop offset="1" stop-color="#e01f2b"/></radialGradient></defs>',
].join('')

export const badge = (film: Film): string => {
  const { face, hands = KEYS, top = '', move } = LOOKS[film]

  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">',
    `<style>.e{transform-origin:20px 20px}.h{transform-origin:20px 37px}${move === undefined ? '' : `@media (prefers-reduced-motion:no-preference){${move}}`}</style>`,
    LIGHT,
    // 頭縮小一點、往上移，讓出鍵盤的位置。
    `<g class="h"><g transform="translate(2.8 -.8) scale(.86)"><path d="${HEAD}" fill="url(#g)"/><path d="${HEAD}" fill="url(#l)"/><path d="${HEAD}" fill="url(#t)"/>`,
    '<ellipse cx="13.6" cy="8.6" rx="5.6" ry="2.9" transform="rotate(-32 13.6 8.6)" fill="url(#s)" opacity=".85"/>',
    `<g transform="translate(0 2.4)">${face}</g></g></g>`,
    KEYBOARD,
    hands === null ? '' : hand(hands[0], 'y') + hand(hands[1], 'z'),
    `${top}</svg>`,
  ].join('')
}
