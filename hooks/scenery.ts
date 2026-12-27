import type { MoodKind } from '../types'
import { coffee } from './film/coffee'
import { busy, calm, cheer, nap, wait } from './film/desk'
import { moon, planet, presses, screens, set } from './film/ship'
import { count } from './format'
import { say } from './lang'
import { steps } from './robot'
import { space, stars } from './space'

/**
 * 簡單版首頁的圖：在飛碟裡操控面板的踢踢、額度錶、大冰美、每天的長條。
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
  /** 每一格在哪張圖的第幾個；沒寫就是照順序。 */
  frame?: readonly number[]
  /** 每一格底下要墊哪一個身體，-1 是不用墊。操作面板時身體不動，只換手，圖才夠小。 */
  body?: readonly number[]
  /** 那幾個不動的身體，排成一列。 */
  bodies?: string
  /** 墊了身體的格子，手在這張圖裡。 */
  arms?: { columns: number; count: number; image: string }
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

// ---- 飛碟駕駛艙 ----

export type Scene = 'busy' | 'wait' | 'cheer' | 'calm' | 'nap'

/** 跑任務就在幾組面板間轉來轉去操控飛碟，等你就停手揮手，做完就歡呼。 */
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

/** 主角那一格放在畫面的哪裡；跟 art/saucer/film.py 的 Cockpit.CELL 一致。 */
const CELL = { x: 160, y: 0 }

const CREAM = '#ffe9c9'
const MINT = '#7fe8c0'
const RED = '#ff5148'

type Glass = keyof typeof screens

/** 每面螢幕的平面大小；內容照這個畫，再用矩陣貼到 3D 的螢幕上。跟 art/pack.cjs 的 GLASS 一致。 */
const GLASS: Readonly<Record<Glass, readonly [number, number]>> = { left: [200, 124], right: [200, 124], scope: [80, 80] }

/**
 * 操控一圈的時間表，單位是第幾格；跟 art/saucer/film.py 的 YAW、PUSH、IGNITE 一致，改一邊要跟著改另一邊。
 * 他操作哪裡，飛碟就怎麼反應：推油門時加速、往左傾，調右邊的導航時往右傾。
 * left、right 是面向那一邊的時候，push 是油門推到底的時候，後面五個是每隻手按到按鍵的時候。
 */
const TURNS = { left: [18, 27], push: [22, 25], right: [35, 42], a1: [0, 6], a2: [10], a3: [6], a4: [36, 42], a5: [39] } as const
const LAP = busy.ms.length
const share = (at: number): string => `${((at / LAP) * 100).toFixed(1)}%`

const line = (d: string, stroke = MINT, more = ''): string => `<path d="${d}" fill="none" stroke="${stroke}"${more}/>`
const dot = (x: number, y: number, r: number, fill = MINT, more = ''): string => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"${more}/>`
const orbit = (rx: number, ry: number, turn: number): string => `<ellipse cx="100" cy="62" rx="${rx}" ry="${ry}" transform="rotate(${turn} 100 62)" fill="none" stroke="${MINT}" opacity=".55"/>`

/** 左邊的星圖：三條軌道，一顆星，自己的位置沿著航線往前。 */
const chart = `${orbit(78, 30, -18)}${orbit(54, 40, 24)}${orbit(30, 14, -10)}${dot(100, 62, 5, CREAM)}${dot(38, 78, 3)}${dot(150, 34, 3.5, CREAM)}${dot(131, 92, 2.5)}${line('M26 104Q78 96 100 62T172 22', CREAM, ' stroke-width="2.4" stroke-dasharray="5 5" class="c"')}<path class="v" d="M0-8l6 14-6-3.5-6 3.5z" fill="${CREAM}"/>`

/** 右邊的姿態儀：地平線跟著飛碟傾斜，旁邊是推力。 */
const attitude = `<g><circle cx="74" cy="62" r="47" fill="#0a2420" stroke="${MINT}" stroke-width="2"/><g class="t" style="transform-origin:74px 62px">${line('M30 62h88', CREAM, ' stroke-width="2.6"')}${line('M54 44h40M60 26h28M54 80h40M60 98h28', MINT, ' stroke-width="1.6" opacity=".7"')}</g>${line('M52 62h12l10 9 10-9h12', CREAM, ' stroke-width="3.4" stroke-linejoin="round"')}</g>${[0, 1, 2].map(i => `<rect x="${140 + i * 18}" y="16" width="11" height="92" rx="4" fill="#123730"/><rect class="g" style="animation-delay:${i * 50}ms" x="${140 + i * 18}" y="${[44, 36, 52][i]}" width="11" height="${[64, 72, 56][i]}" rx="4" fill="${i === 1 ? CREAM : MINT}"/>`).join('')}`

/** 小雷達：掃描線一直轉。 */
const radar = `<g fill="none" stroke="${MINT}" stroke-width="1.4"><circle cx="40" cy="40" r="35" opacity=".8"/><circle cx="40" cy="40" r="21" opacity=".5"/><path d="M40 4v72M4 40h72" opacity=".4"/></g><path class="o" style="transform-origin:40px 40px" d="M40 40V5a35 35 0 0 1 30 17z" fill="${MINT}" opacity=".5"/>${dot(56, 25, 3.5, CREAM, ' class="q"')}${dot(24, 52, 2.8, CREAM, ' class="q" style="animation-delay:-.4s"')}`

/** 螢幕上的大字。面板窄的時候螢幕只有二十幾個像素寬，所以分成兩行、字盡量大。 */
const said = (rows: readonly string[], size: number, fill: string): string =>
  `<g font-family="'Microsoft JhengHei UI','PingFang TC',sans-serif" font-size="${size}" font-weight="700" text-anchor="middle" fill="${fill}">${rows.map((row, i) => `<text x="100" y="${Math.round(62 + size * (0.36 + (i - (rows.length - 1) / 2) * 1.04))}">${row}</text>`).join('')}</g>`

/** 每種情況，各面螢幕上顯示什麼。上面有字，字跟著語言換，所以每次重新組。 */
const shownOn = (): Readonly<Record<Scene, Partial<Record<Glass, string>>>> => ({
  busy: { left: chart, right: attitude, scope: radar },
  wait: {
    left: said(say(['等你', '回覆'], ['Your', 'turn']), 52, '#fff'),
    right: `<g class="r"><circle cx="100" cy="62" r="46" fill="${RED}"/><path d="M100 36v29" stroke="#fff" stroke-width="12" stroke-linecap="round"/><circle cx="100" cy="86" r="7.5" fill="#fff"/></g>`,
    scope: radar,
  },
  cheer: { left: said([say('完成', 'Done')], 76, MINT), right: line('M58 64l30 28 54-60', MINT, ' stroke-width="17" stroke-linecap="round" stroke-linejoin="round"'), scope: radar },
  calm: { left: `<g opacity=".7">${chart}</g>`, right: `<g opacity=".7">${attitude}</g>`, scope: `<g opacity=".7">${radar}</g>` },
  nap: { left: dot(100, 62, 5, MINT, ' opacity=".5"') },
})

/** 飛碟的反應。推油門（往前）和按點火都會加速，星星拉成線。 */
const { left, push, right, a3: [ignited] } = TURNS
const leaning = (name: string, turn: number): string =>
  `@keyframes ${name}{0%,${share(left[0] - 5)}{transform:rotate(0)}${share(left[0] + 2)},${share(left[1])}{transform:rotate(${turn}deg)}${share(right[0] + 1)},${share(right[1])}{transform:rotate(${-turn}deg)}100%{transform:rotate(0)}}`

const ACTS = [
  // 整個窗外傾斜；姿態儀上的地平線跟著反方向歪。
  leaning('b', 3.5),
  leaning('t', -13),
  // 加速：點火時衝一下，推油門時衝到底。慢慢飛的星星同時淡掉。
  ...(['w', 'j'] as const).map(name => {
    const at = (speed: number) => `{opacity:${name === 'w' ? speed : Number((1 - speed * 0.85).toFixed(2))}}`

    return `@keyframes ${name}{0%,${share(ignited - 1)}${at(0)}${share(ignited + 0.5)}${at(0.8)}${share(left[0] - 5)},${share(left[0] + 1)}${at(0)}${share(push[0])},${share(push[1])}${at(1)}${share(push[1] + 6)},100%${at(0)}}`
  }),
  `@keyframes g{0%,${share(left[0])}{transform:scaleY(.6)}${share(push[0])},${share(push[1])}{transform:scaleY(1.15)}${share(push[1] + 6)},100%{transform:scaleY(.6)}}`,
].join('')

/** 按下去的地方亮一下。 */
const flashes = (): { art: string; css: string } => {
  const names = ['a1', 'a2', 'a3', 'a4', 'a5'] as const
  // 每次按下去的前一格都要寫成全暗，不然瀏覽器會從上一次一路慢慢亮上來。
  const seen = (name: (typeof names)[number]) =>
    `@keyframes ${name}{0%{opacity:0}${TURNS[name].map(at => `${share(Math.max(0, at - 1))}{opacity:0}${share(at + 0.1)}{opacity:1}${share(at + 1.5)}{opacity:.35}${share(at + 2.5)}{opacity:0}`).join('')}100%{opacity:0}}`
  const { front, ignite, right: far } = presses
  const at = ([x, y]: readonly number[], name: string, size: number) => `<ellipse class="k ${name}" cx="${x}" cy="${y}" rx="${size}" ry="${(size * 0.55).toFixed(1)}" fill="url(#s)"/>`

  return {
    art: `<radialGradient id="s"><stop stop-color="#fff3d6"/><stop offset=".45" stop-color="#ffb765" stop-opacity=".75"/><stop offset="1" stop-color="#ff9a3d" stop-opacity="0"/></radialGradient>${at(front[0], 'a1', 20)}${at(front[1], 'a2', 20)}${at(ignite[0], 'a3', 30)}${at(far[0], 'a4', 20)}${at(far[1], 'a5', 20)}`,
    css: names.map(seen).join(''),
  }
}

/** 首頁最上面的畫面，疊成兩層才放得下高解析度的圖（一張有字數上限）。後面這層由後到前：窗外、螢幕內容、駕駛艙。 */
export const cockpit = (scene: Scene): string => {
  const total = busy.ms.reduce((n, one) => n + one, 0)
  const isBusy = scene === 'busy'
  const glass = (Object.keys(GLASS) as Glass[]).map(name => {
    const [w, h] = GLASS[name]

    // 底色畫得比螢幕大一圈；多的會被駕駛艙那張圖蓋住，邊緣才不會漏出縫。
    return `<g transform="matrix(${screens[name].join(',')})"><rect x="-14" y="-14" width="${w + 28}" height="${h + 28}" fill="${scene === 'nap' ? '#05100e' : 'url(#k)'}"/>${shownOn()[scene][name] ?? ''}</g>`
  })
  const css = [
    isBusy ? `${['b', 'w', 'j', 't', 'g'].map(name => `.${name}{animation:${name} ${total}ms ease-in-out infinite}`).join('')}.v{animation:v ${total}ms linear infinite}` : '',
    scene === 'nap' ? '' : '.o{animation:o 2.4s linear infinite}.c{animation:c .8s linear infinite}',
    '.q{animation:q 1.2s ease-in-out infinite}.r{animation:q 1.2s ease-in-out infinite}',
  ].join('')

  return [
    open(600, 250),
    `<style>.b{transform-origin:300px 95px}.w{opacity:0}.g{transform-box:fill-box;transform-origin:bottom}.v{offset-path:path('M26 104Q78 96 100 62T172 22');offset-rotate:auto 90deg;offset-distance:45%}${moving(css)}`,
    `${isBusy ? ACTS : ''}@keyframes v{0%{offset-distance:8%;opacity:0}12%,88%{opacity:1}100%{offset-distance:96%;opacity:0}}@keyframes c{to{stroke-dashoffset:-10}}@keyframes q{50%{opacity:.3}}@keyframes o{to{transform:rotate(360deg)}}</style>`,
    `<defs><linearGradient id="k" x2="0" y2="1"><stop stop-color="#123b34"/><stop offset="1" stop-color="#071c19"/></linearGradient><clipPath id="p"><rect width="600" height="250" rx="22"/></clipPath></defs>`,
    `<g clip-path="url(#p)"><rect width="600" height="250" fill="#04060d"/><g class="b">${space}${scene === 'nap' ? '' : `<g class="j">${stars('cruise')}</g>`}${isBusy ? `<g class="w">${stars('warp')}</g>` : ''}`,
    `<image x="62" y="-22" width="200" height="133.3" ${photo(planet)}/><image x="431" y="17" width="26" height="26" ${photo(moon)}/></g>`,
    ...glass,
    `<image width="600" height="250" ${photo(set)}/>`,
    // 睡著了就把整個駕駛艙調暗。
    scene === 'nap' ? '<rect width="600" height="250" fill="#02040a" opacity=".5"/>' : '',
    '</g></svg>',
  ].join('')
}

/** 前面這層：踢踢和他握著的油門，還有按下去的亮光。 */
export const pilot = (scene: Scene): string => {
  const { width, height, ms, still, loops, image, columns = ms.length, frame, body, bodies, arms }: Strip = STRIPS[scene]
  const total = ms.reduce((n, one) => n + one, 0)
  const isHeld = (i: number) => (body?.[i] ?? -1) >= 0
  const at = (n: number, across: number) => `translate(${-(n % across) * width}px,${-Math.floor(n / across) * height}px)`
  const away = 'translate(0,999px)'
  // 三層：整個人（轉身時）、不動的身體、手。同一張圖裡切換，不會有一格對不上。
  const whole = (i: number) => (isHeld(i) ? away : at(frame?.[i] ?? i, columns))
  const under = (i: number) => (isHeld(i) ? at(body?.[i] ?? 0, 9) : away)
  const over = (i: number) => (isHeld(i) ? at(frame?.[i] ?? 0, arms?.columns ?? 1) : away)
  const layers = [['f', whole], ...(arms === undefined ? [] : ([['m', under], ['h', over]] as const))] as const
  const reel = (name: string, count: number, across: number, data: string) => `<image class="${name}" width="${width * across}" height="${height * Math.ceil(count / across)}" ${photo(data)}/>`
  const { art, css } = scene === 'busy' ? flashes() : { art: '', css: '' }
  const play = [
    ms.length === 1 ? '' : layers.map(([name]) => `.${name}{animation:${name} ${total}ms step-end ${loops === 0 ? 'infinite' : loops}}`).join(''),
    scene === 'busy' ? [1, 2, 3, 4, 5].map(n => `.a${n}{animation:a${n} ${total}ms linear infinite}`).join('') : '',
  ].join('')

  return [
    open(600, 250),
    `<style>${layers.map(([name, where]) => `.${name}{transform:${where(still)}}${steps(name, ms, where)}`).join('')}.k{opacity:0}${moving(play)}${css}</style>`,
    '<clipPath id="p"><rect width="600" height="250" rx="22"/></clipPath><g clip-path="url(#p)">',
    art,
    `<svg x="${CELL.x}" y="${CELL.y}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    reel('f', frame === undefined ? ms.length : frame.filter((_, i) => !isHeld(i)).length, columns, image),
    bodies === undefined ? '' : reel('m', 3, 3, bodies),
    arms === undefined ? '' : reel('h', arms.count, arms.columns, arms.image),
    '</svg>',
    '</g></svg>',
  ].join('')
}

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
