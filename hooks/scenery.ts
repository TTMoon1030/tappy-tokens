import type { MoodKind } from '../types'
import { coffee } from './film/coffee'
import { busy, calm, cheer, nap, screens, set, shade, wait } from './film/desk'
import { count } from './format'
import { say } from './lang'
import { steps } from './robot'

/**
 * 簡單版首頁的圖：在好幾台裝置間忙的工作台、額度錶、大冰美、每天的長條。
 * 白色桌面、深灰裝置，只有主角和少數按鍵是珊瑚色；沒有用處的裝飾就不放。
 * 3D 都是先算好的（art/），動作用 CSS 播；使用者要求減少動態時停在完成的樣子。
 */

/** 一排拍好的格子。 */
export type Strip = {
  width: number
  height: number
  still: number
  /** 播幾次；0 是一直播。 */
  loops: number
  ms: readonly number[]
  /** 圖一列放幾格；沒寫就是全部一列。 */
  columns?: number
  /** 每一格底下要墊哪一格身體，-1 是不用墊。打字時身體不動，只換手，圖才夠小。 */
  body?: readonly number[]
  image: string
}

/** 主角身上的珊瑚色，也是面板的主色：重點數字、今天、正在做的都用它。 */
const CORAL = '#ff7a50'
const GOOD = '#2fb573'
const WARM = '#c98a12'
const HOT = '#dc3545'
const GRAY = '#8e8e93'

const moving = (css: string): string =>
  `@media (prefers-reduced-motion:no-preference){${css}}`

const open = (width: number, height: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`

const photo = (data: string): string => `href="data:image/avif;base64,${data}"`

// ---- 工作台 ----

export type Phase = 'day' | 'dusk' | 'night'

export const phaseOf = (at: number): Phase => {
  const hour = new Date(at).getHours()

  return hour >= 6 && hour < 17 ? 'day' : hour >= 17 && hour < 19 ? 'dusk' : 'night'
}

/** 房間的顏色；shade 是蓋在家具上的夜色，螢幕和主角自己會發光，所以不蓋。 */
const ROOM: Readonly<Record<Phase, { wall: string; low: string; floor: string; near: string; shade: string }>> = {
  day: { wall: '#d5dfe9', low: '#e9eff5', floor: '#d3dae2', near: '#e6ebf0', shade: '' },
  dusk: { wall: '#cdb3b4', low: '#f3d8c6', floor: '#d6b9ac', near: '#ecd6c8', shade: 'fill="#d9794a" opacity=".12"' },
  night: { wall: '#141924', low: '#1e2532', floor: '#1a202b', near: '#262e3c', shade: 'fill="#0b0f18" opacity=".55"' },
}

/** 牆和地板的交界，跟 3D 鏡頭看到的後牆位置一致。 */
const HORIZON = 97

export type Scene = 'busy' | 'wait' | 'cheer' | 'calm' | 'nap'

/** 跑任務就在幾台裝置間轉來轉去瘋狂打字，等你就停手揮手，做完就歡呼。 */
export const sceneOf = (kind: MoodKind): Scene =>
  kind === 'think' || kind === 'work'
    ? 'busy'
    : kind === 'wait'
      ? 'wait'
      : kind === 'done'
        ? 'cheer'
        : kind === 'sleep'
          ? 'nap'
          : 'calm'

const STRIPS = { busy, wait, cheer, calm, nap }

const ICE = '#8fb4d9'
const PALE = '#e9eef5'
const MINT = '#43e08c'

type Glass = keyof typeof screens

/**
 * 每面螢幕的平面大小；內容照這個畫，再用矩陣貼到 3D 的螢幕上。
 * 裝置都正對著主角，所以只有鏡頭真的看得到正面的才在這裡；兩台筆電我們看到的是背面。
 */
const GLASS: Readonly<Record<Glass, readonly [number, number]>> = {
  wide_left: [200, 101],
  wide_right: [200, 101],
  tablet: [96, 68],
  phone: [42, 80],
  rack: [66, 140],
}

const bar = (x: number, y: number, width: number, height: number, fill: string, more = ''): string =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${Math.min(3, height / 2)}" fill="${fill}"${more}/>`

/** 一行一行的程式碼。畫兩份接在一起，往上捲就看不到接縫。 */
const code = (rows: number, gap: number, wide: number, copies: number): string =>
  Array.from({ length: rows * copies }, (_, i) => {
    const n = i % rows
    const indent = [0, 8, 16, 16, 8, 24, 16, 0][n % 8] ?? 0
    const first = wide * (0.16 + ((n * 7) % 5) * 0.05)
    const second = wide * (0.18 + ((n * 5) % 4) * 0.09)

    return bar(8 + indent, 8 + i * gap, first, 4.5, [CORAL, ICE, PALE][n % 3] ?? PALE) + bar(13 + indent + first, 8 + i * gap, second, 4.5, PALE, ' opacity=".55"')
  }).join('')

const BARS = [38, 62, 30, 74, 50, 66, 44, 58]

const chart = BARS.map((tall, i) => bar(12 + i * 23, 93 - tall, 14, tall, i % 3 === 1 ? CORAL : ICE, ` class="g" style="animation-delay:${((i % 3) * 0.05).toFixed(2)}s"`)).join('')

const tiles = Array.from({ length: 12 }, (_, i) =>
  bar(6 + (i % 4) * 23, 6 + Math.floor(i / 4) * 18, 19, 14, i % 5 === 0 ? '#fff' : i % 3 === 0 ? CORAL : ICE, ` class="q" style="animation-delay:-${((i * 7) % 12) / 10}s"`),
).join('')

const pings = bar(6, 10, 30, 16, CORAL, ' class="p"') + bar(6, 32, 30, 12, PALE) + bar(6, 50, 30, 12, PALE, ' opacity=".6"')

/** 主機櫃的燈：每層三顆，快慢不一。 */
const lights = Array.from({ length: 18 }, (_, i) =>
  `<circle cx="${14 + (i % 3) * 11}" cy="${13 + Math.floor(i / 3) * 23.3}" r="2.6" fill="${[MINT, CORAL, ICE][(i * 5) % 3] ?? MINT}" class="l" style="animation-delay:-${((i * 7) % 10) / 10}s"/>`,
).join('')

const said = (text: string, size: number, fill: string, y: number): string =>
  `<text x="100" y="${y}" font-family="'Microsoft JhengHei UI','PingFang TC',sans-serif" font-size="${size}" font-weight="700" text-anchor="middle" fill="${fill}">${text}</text>`

const TICK = `<path d="M71 53l20 19 38-42" fill="none" stroke="${MINT}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`

/** 每種情況，各面螢幕上顯示什麼。上面有字，字跟著語言換，所以每次重新組。 */
const shownOn = (): Readonly<Record<Scene, Partial<Record<Glass, string>>>> => ({
  busy: { wide_left: `<g class="t">${code(10, 10.1, 160, 2)}</g>`, wide_right: chart, tablet: tiles, phone: pings, rack: lights },
  wait: {
    wide_left: `<g class="r"><circle cx="100" cy="50" r="33" fill="#ff4b45"/><path d="M100 32v22" stroke="#fff" stroke-width="9" stroke-linecap="round"/><circle cx="100" cy="68" r="5" fill="#fff"/></g>`,
    wide_right: said(say('等你回覆', 'Your turn'), 36, '#fff', 63),
    tablet: `<g opacity=".5">${tiles}</g>`,
    phone: `<g class="r">${bar(6, 12, 30, 18, '#ff4b45')}</g>`,
    rack: lights,
  },
  cheer: { wide_left: TICK, wide_right: said(say('完成', 'Done'), 42, MINT, 65), phone: bar(6, 12, 30, 14, MINT), rack: lights },
  calm: {
    wide_left: `<g opacity=".55">${code(8, 11.2, 160, 1)}</g>`,
    wide_right: `<g opacity=".55">${chart}</g>`,
    phone: bar(6, 12, 30, 12, PALE, ' opacity=".4"'),
    rack: `<g opacity=".6">${lights}</g>`,
  },
  nap: { rack: `<circle cx="14" cy="13" r="2.6" fill="${MINT}" opacity=".7"/>` },
})

/**
 * 瘋狂打字一圈的時間表，單位是第幾格；跟 art/render.py 的 YAW 一致。
 * 主角在用哪一台，那邊的螢幕才會動、鍵盤才會冒出敲擊的線。
 */
const TURNS = { front: [0, 7], left: [12, 20], right: [25, 33] } as const
const LAP = busy.ms.length
const share = (at: number): string => `${((at / LAP) * 100).toFixed(1)}%`

/** 每三格敲一下：敲到的那一格半亮，然後暗掉。 */
const flicker = (name: string, [from, to]: readonly [number, number]): string =>
  `@keyframes ${name}{0%{opacity:0}${Array.from({ length: to - from }, (_, i) => `${share(from + i)}{opacity:${i % 3 === 0 ? 1 : i % 3 === 1 ? 0.6 : 0}}`).join('')}${share(to)},100%{opacity:0}}`

const ACTS = [
  // 左邊的程式碼：轉過去打的時候才往上捲，剛好捲完一整頁，接回開頭看不出來。
  `@keyframes t{0%,${share(TURNS.left[0])}{transform:translateY(0)}${share(TURNS.left[1])},100%{transform:translateY(-101px)}}`,
  // 右邊的長條圖：打的時候才跳。
  `@keyframes g{0%,${share(25)}{transform:scaleY(1)}${share(27)}{transform:scaleY(.4)}${share(29)}{transform:scaleY(.9)}${share(31)}{transform:scaleY(.5)}${share(33)},100%{transform:scaleY(1)}}`,
  // 手機：第 3 格右手點下去的時候亮一下。
  `@keyframes p{0%,${share(2.8)}{opacity:.45}${share(3)}{opacity:1;transform:scale(1.25)}${share(8)},100%{opacity:.45}}`,
  flicker('a', TURNS.front),
  flicker('b', TURNS.left),
  flicker('c', TURNS.right),
].join('')

/** 手敲下去的地方，冒出三條短短的線：正面、左邊、右邊。 */
const TAPS = ([[300, 193, 'a'], [189, 158, 'b'], [411, 158, 'c']] as const)
  .map(([x, y, name]) => `<path class="k ${name}" d="M${x - 15} ${y - 5}l-6-6M${x} ${y - 10}v-9M${x + 15} ${y - 5}l6-6"/>`)
  .join('')

/** 晚上螢幕的光打在牆上和地上。 */
const GLOW =
  '<radialGradient id="n"><stop stop-color="#7fb0e6" stop-opacity=".34"/><stop offset="1" stop-color="#7fb0e6" stop-opacity="0"/></radialGradient><ellipse cx="140" cy="80" rx="150" ry="95" fill="url(#n)"/><ellipse cx="460" cy="80" rx="150" ry="95" fill="url(#n)"/>'

/** 首頁最上面的畫面。由後到前：牆和地板、家具和裝置、螢幕內容、主角。 */
export const office = (scene: Scene, phase: Phase): string => {
  const { width, height, ms, still, loops, image, columns = ms.length, body }: Strip = STRIPS[scene]
  const cells = body === undefined ? ms.length : Math.max(...body) + 1
  const room = ROOM[phase]
  const total = ms.reduce((n, one) => n + one, 0)
  const frame = (i: number) => `translate(${-(i % columns) * width}px,${-Math.floor(i / columns) * height}px)`
  const under = (i: number) => ((body?.[i] ?? -1) < 0 ? 'translate(0,999px)' : frame(body?.[i] ?? 0))
  const css = [
    scene === 'nap' ? '' : `.f{animation:f ${total}ms step-end ${loops === 0 ? 'infinite' : loops}}${body === undefined ? '' : `.m{animation:m ${total}ms step-end infinite}`}`,
    scene === 'busy'
      ? `${['t', 'g', 'p', 'a', 'b', 'c'].map(name => `.${name}{animation:${name} ${total}ms ${/[abc]/.test(name) ? 'step-end' : 'linear'} infinite}`).join('')}.q{animation:q .66s step-end infinite}`
      : '',
    scene === 'nap' ? '' : '.l{animation:q .9s step-end infinite}',
    scene === 'wait' || scene === 'calm' ? '.r{animation:q 1.2s ease-in-out infinite}' : '',
  ].join('')
  const glass = (Object.keys(GLASS) as Glass[]).map(name => {
    const [w, h] = GLASS[name]

    return `<svg x="0" y="0" width="600" height="250" overflow="visible"><g transform="matrix(${screens[name].join(',')})"><svg width="${w}" height="${h}">${shownOn()[scene][name] ?? ''}</svg></g></svg>`
  })

  return [
    open(600, 250),
    `<style>.f{transform:${frame(still)}}${body === undefined ? '' : `.m{transform:${under(still)}}${steps('m', ms, under)}`}.g{transform-box:fill-box;transform-origin:bottom}.k{opacity:0}${moving(css)}${steps('f', ms, frame)}`,
    `${scene === 'busy' ? ACTS : ''}@keyframes q{50%{opacity:.25}}</style>`,
    `<defs><linearGradient id="k" x2="0" y2="1"><stop stop-color="${room.wall}"/><stop offset="1" stop-color="${room.low}"/></linearGradient><linearGradient id="j" x2="0" y2="1"><stop stop-color="${room.floor}"/><stop offset="1" stop-color="${room.near}"/></linearGradient><clipPath id="p"><rect width="600" height="250" rx="22"/></clipPath></defs>`,
    `<g clip-path="url(#p)"><rect width="600" height="${HORIZON}" fill="url(#k)"/><rect y="${HORIZON}" width="600" height="${250 - HORIZON}" fill="url(#j)"/><rect y="${HORIZON - 5}" width="600" height="5" fill="#fff" opacity="${phase === 'night' ? 0.07 : 0.55}"/>`,
    `<image width="600" height="250" preserveAspectRatio="none" ${photo(shade)}/><image width="600" height="250" ${photo(set)}/>`,
    room.shade === '' ? '' : `<rect width="600" height="250" ${room.shade}/>`,
    phase === 'night' && scene !== 'nap' ? GLOW : '',
    ...glass,
    `<svg x="${CELL.x}" y="${CELL.y}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><image id="z" width="${width * columns}" height="${height * Math.ceil(cells / columns)}" ${photo(image)}/></defs>${body === undefined ? '' : '<use class="m" href="#z"/>'}<use class="f" href="#z"/></svg>`,
    scene === 'busy' ? `<g stroke="${CORAL}" stroke-width="3" stroke-linecap="round" fill="none">${TAPS}</g>` : '',
    '</g></svg>',
  ].join('')
}

/** 主角那一格放在畫面的哪裡；跟 art/render.py 的 Office.CELL 一致。 */
const CELL = { x: 160, y: 0 }

// ---- 額度錶 ----

const polar = (r: number, turn: number): string => {
  const angle = Math.PI * (1 - turn)

  return `${(130 + r * Math.cos(angle)).toFixed(1)} ${(122 - r * Math.sin(angle)).toFixed(1)}`
}

/** 半圈的長度，拿來算亮到哪裡。 */
const HALF = Math.PI * 92

/** 本週額度還剩多少：一道弧線，剩多少亮多少。left 是 0 到 1。 */
export const fuelGauge = (left: number, isEntering: boolean): string => {
  const at = Math.min(1, Math.max(0, left))
  const isLow = at < 0.2
  const tone = isLow ? HOT : CORAL
  const bow = `M${polar(92, 0)}A92 92 0 0 1 ${polar(92, 1)}`
  const lit = Math.max(0.1, at * HALF).toFixed(1)
  const moves = `${isEntering ? '.n{animation:n 1.2s cubic-bezier(.2,.8,.2,1) backwards}' : ''}${isLow ? '.w{animation:w 1.2s ease-in-out infinite}' : ''}`

  return [
    open(260, 150),
    `<style>${moving(moves)}@keyframes n{from{stroke-dasharray:.1 ${HALF.toFixed(1)}}}@keyframes w{50%{opacity:.25}}</style>`,
    `<g fill="none" stroke-width="14" stroke-linecap="round"><path d="${bow}" stroke="${GRAY}" stroke-opacity=".22"/><path class="n" d="${bow}" stroke="${tone}" stroke-dasharray="${lit} ${HALF.toFixed(1)}"/></g>`,
    `<g font-family="system-ui,sans-serif" font-weight="600" font-size="16" fill="${GRAY}" text-anchor="middle"><text x="38" y="147">E</text><text x="222" y="147">F</text></g>`,
    `<path class="${isLow ? 'w' : ''}" transform="translate(112 74) scale(1.9)" d="M11 0L1 13h7l-2 11L18 9h-8z" fill="${isLow ? HOT : GRAY}"/>`,
    '</svg>',
  ].join('')
}

// ---- 大冰美 ----

const CUP = { width: 101, height: 140, last: 10 }

/** 一杯多少錢；只拿來打比方。 */
export const CUP_PRICE = 50

/** 英文版的一杯冰咖啡，美元。 */
export const CUP_DOLLARS = 4

/** 最多畫這麼多杯，再多就只用文字說。 */
const MOST_CUPS = 5

/** 花的錢等於幾杯大冰美：一杯一杯倒滿，最後一杯倒到剩下的比例。 */
export const coffeeCups = (cups: number, isEntering: boolean): string => {
  const shown = Math.max(1, Math.min(MOST_CUPS, Math.ceil(cups)))
  const levels = Array.from({ length: shown }, (_, i) => {
    const part = Math.min(1, Math.max(0, cups - i))

    return part > 0 ? Math.max(1, Math.round(part * CUP.last)) : 0
  })
  const x = (level: number) => `translateX(${-level * CUP.width}px)`
  const rules = levels.map((level, i) => `.u${i}{transform:${x(level)}}`).join('')
  const pours = levels
    .map((level, i) =>
      level > 0 ? `.u${i}{animation:u${i} ${level * 55}ms steps(${level}) ${i * 420}ms backwards}` : '',
    )
    .join('')
  const width = shown * 74

  return [
    open(width, 104),
    `<style>${rules}${isEntering ? moving(pours) : ''}${isEntering ? levels.map((_, i) => `@keyframes u${i}{from{transform:${x(0)}}}`).join('') : ''}</style>`,
    `<defs><image id="i" width="${CUP.width * (CUP.last + 1)}" height="${CUP.height}" ${photo(coffee)}/></defs>`,
    levels
      .map(
        (_, i) =>
          `<svg x="${i * 74}" width="75" height="104" viewBox="0 0 ${CUP.width} ${CUP.height}"><g class="u${i}"><use href="#i"/></g></svg>`,
      )
      .join(''),
    '</svg>',
  ].join('')
}

// ---- 每天的長條 ----

const dayName = (day: number): string => say('日一二三四五六'.charAt(day), ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day] ?? '')

/** 長條上面的短數字：1,234 萬、1.2 億。 */
const inTenThousands = (n: number): string =>
  n >= 99_995_000
    ? `${(n / 100_000_000).toFixed(1)} 億`
    : n >= 10_000
      ? `${Math.round(n / 10_000).toLocaleString('en-US')} 萬`
      : '1 萬內'

/** 每天一根，今天用珊瑚色；上面寫幾萬 token，底下寫星期。 */
export const dayBars = (
  days: readonly { at: number; tokens: number }[],
  isEntering: boolean,
  hasToday = true,
): string => {
  const most = Math.max(...days.map(day => day.tokens), Number.MIN_VALUE)
  const slot = 600 / days.length
  const width = slot * 0.6

  return [
    open(600, 196),
    `<style>.g{transform-box:fill-box;transform-origin:bottom}${isEntering ? moving('.g{animation:g .7s cubic-bezier(.3,1.4,.5,1) backwards}') : ''}@keyframes g{from{transform:scaleY(0)}}</style>`,
    `<defs><linearGradient id="y" x2="0" y2="1"><stop stop-color="#ffb097"/><stop offset="1" stop-color="#ff7a50"/></linearGradient></defs>`,
    ...days.map(({ at, tokens }, i) => {
      // 以前的週沒有今天，改成標出用最多的那天。
      const isToday = hasToday ? i === days.length - 1 : tokens === most
      const day = new Date(at)
      const tall = tokens > 0 ? Math.max(12, (tokens / most) * 138) : 6
      const x = i * slot + (slot - width) / 2

      const name = !hasToday
        ? `${day.getMonth() + 1}/${day.getDate()}`
        : isToday
          ? say('今天', 'Today')
          : dayName(day.getDay())
      const shown = tokens > 0 ? say(inTenThousands, count)(tokens) : ''

      return `<text x="${(x + width / 2).toFixed(1)}" y="${(132 - tall + 22).toFixed(1)}" font-family="system-ui,sans-serif" font-size="16" text-anchor="middle" fill="${GRAY}">${shown}</text><rect class="g" style="animation-delay:${i * 35}ms" x="${x.toFixed(1)}" y="${(162 - tall).toFixed(1)}" width="${width.toFixed(1)}" height="${tall.toFixed(1)}" rx="${Math.min(9, tall / 2)}" fill="${isToday ? 'url(#y)' : GRAY}" fill-opacity="${isToday ? 1 : tokens > 0 ? 0.42 : 0.2}"/><text x="${(x + width / 2).toFixed(1)}" y="189" font-family="'Microsoft JhengHei UI','PingFang TC',sans-serif" font-size="19" text-anchor="middle" fill="${isToday ? '#e8602f' : GRAY}" font-weight="${isToday ? 800 : 500}">${name}</text>`
    }),
    '</svg>',
  ].join('')
}

// ---- 一條比例 ----

export type Slice = { share: number; color: string }

/** 圓角長條；剛打開時從左邊長出來。 */
export const meterBar = (slices: readonly Slice[], height: number, isEntering: boolean): string => {
  let x = 0
  const parts = slices.map(({ share, color }) => {
    const from = x
    x += Math.max(0, share) * 600

    return `<rect x="${from.toFixed(1)}" width="${Math.max(0, share * 600).toFixed(1)}" height="${height}" fill="${color}"/>`
  })

  // 高度由外面固定，寬度跟著面板拉長。
  return `${open(600, height).replace('>', ' preserveAspectRatio="none">')}<style>${isEntering ? moving('.m{animation:m .8s cubic-bezier(.2,.8,.2,1) backwards}') : ''}@keyframes m{from{transform:scaleX(0)}}</style><clipPath id="c"><rect width="600" height="${height}" rx="${height / 2}"/></clipPath><g clip-path="url(#c)"><rect width="600" height="${height}" fill="${GRAY}" fill-opacity=".2"/><g class="m">${parts.join('')}</g></g></svg>`
}

// ---- 階段的圓點 ----

/** 階段的號碼；正在做的那一個會一圈一圈亮起來。 */
export const stageDot = (index: number, isCurrent: boolean): string =>
  `${open(48, 48)}<style>.p{transform-origin:24px 24px}${isCurrent ? moving('.p{animation:p 1.5s ease-out infinite}') : ''}@keyframes p{from{transform:scale(.7);opacity:.7}to{transform:scale(1.15);opacity:0}}</style>${isCurrent ? `<circle class="p" cx="24" cy="24" r="20" fill="${CORAL}"/>` : ''}<circle cx="24" cy="24" r="16" fill="${isCurrent ? CORAL : GRAY}" fill-opacity="${isCurrent ? 1 : 0.28}"/><text x="24" y="31" font-family="system-ui,sans-serif" font-size="19" font-weight="700" text-anchor="middle" fill="${isCurrent ? '#2a2430' : GRAY}">${index}</text></svg>`

export const COLORS = { CORAL, GOOD, WARM, HOT, GRAY } as const
