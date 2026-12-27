import { busy, calm, cheer, nap, screens, set, shade, wait } from './film/office'
import { say } from './lang'
import { actor, moving, open, pane, photo, said } from './stage'
import type { Scene } from './stage'

/** 環境之二：白色弧形工作台的辦公室，踢踢在好幾台裝置間打字，窗外的天色跟著時間變。3D 是先算好的（art/office.py），螢幕即時畫。 */

const STRIPS = { busy, wait, cheer, calm, nap }

const CORAL = '#ff7a50'
const ICE = '#8fb4d9'
const PALE = '#e9eef5'
const MINT = '#43e08c'

// ---- 房間 ----

export type Phase = 'day' | 'dusk' | 'night'

export const phaseOf = (at: number): Phase => {
  const hour = new Date(at).getHours()

  return hour >= 6 && hour < 17 ? 'day' : hour >= 17 && hour < 19 ? 'dusk' : 'night'
}

/** 房間的顏色；dim 是家具要調暗多少，螢幕和主角自己會發光，所以不調。 */
const ROOM: Readonly<Record<Phase, { wall: string; low: string; floor: string; near: string; dim: string }>> = {
  day: { wall: '#d5dfe9', low: '#e9eff5', floor: '#d3dae2', near: '#e6ebf0', dim: '' },
  dusk: { wall: '#cdb3b4', low: '#f3d8c6', floor: '#d6b9ac', near: '#ecd6c8', dim: 'brightness(.94) sepia(.16)' },
  night: { wall: '#141924', low: '#1e2532', floor: '#1a202b', near: '#262e3c', dim: 'brightness(.46)' },
}

/** 牆和地板的交界，跟 3D 鏡頭看到的後牆位置一致。 */
const HORIZON = 97

type Glass = keyof typeof screens

/**
 * 每面螢幕的平面大小；內容照這個畫，再用矩陣貼到 3D 的螢幕上。
 * 裝置都正對著主角，所以只有鏡頭真的看得到正面的才在這裡；兩台筆電我們看到的是背面。
 */
const GLASS: Readonly<Record<Glass, readonly [number, number]>> = {
  wide_left: [200, 103],
  wide_right: [200, 103],
  tablet: [96, 69],
  phone: [42, 76],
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

const TICK = `<path d="M71 53l20 19 38-42" fill="none" stroke="${MINT}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`

/** 每種情況，各面螢幕上顯示什麼。上面有字，字跟著語言換，所以每次重新組。 */
const shownOn = (): Readonly<Record<Scene, Partial<Record<Glass, string>>>> => ({
  busy: { wide_left: `<g class="t">${code(10, 10.3, 160, 2)}</g>`, wide_right: chart, tablet: tiles, phone: pings, rack: lights },
  wait: {
    wide_left: `<g class="r"><circle cx="100" cy="50" r="33" fill="#ff4b45"/><path d="M100 32v22" stroke="#fff" stroke-width="9" stroke-linecap="round"/><circle cx="100" cy="68" r="5" fill="#fff"/></g>`,
    wide_right: said([say('等你回覆', 'Your turn')], 36, '#fff', [100, 51]),
    tablet: `<g opacity=".5">${tiles}</g>`,
    phone: `<g class="r">${bar(6, 12, 30, 18, '#ff4b45')}</g>`,
    rack: lights,
  },
  cheer: { wide_left: TICK, wide_right: said([say('完成', 'Done')], 42, MINT, [100, 51]), phone: bar(6, 12, 30, 14, MINT), rack: lights },
  calm: {
    wide_left: `<g opacity=".55">${code(8, 11.2, 160, 1)}</g>`,
    wide_right: `<g opacity=".55">${chart}</g>`,
    phone: bar(6, 12, 30, 12, PALE, ' opacity=".4"'),
    rack: `<g opacity=".6">${lights}</g>`,
  },
  nap: { rack: `<circle cx="14" cy="13" r="2.6" fill="${MINT}" opacity=".7"/>` },
})

/**
 * 打字一圈的時間表，單位是第幾格；跟 art/render.py 的 YAW 一致，改一邊要跟著改另一邊。
 * 主角在用哪一台，那邊的螢幕才會動、鍵盤才會冒出敲擊的線。
 */
const TURNS = { front: [0, 7], left: [12, 20], right: [25, 33] } as const
const LAP = busy.ms.length
/** 一圈幾毫秒。 */
const ROUND = busy.ms.reduce((n, one) => n + one, 0)
const share = (at: number): string => `${((at / LAP) * 100).toFixed(1)}%`

/** 每三格敲一下：敲到的那一格半亮，然後暗掉。 */
const flicker = (name: string, [from, to]: readonly [number, number]): string =>
  `@keyframes ${name}{0%{opacity:0}${Array.from({ length: to - from }, (_, i) => `${share(from + i)}{opacity:${i % 3 === 0 ? 1 : i % 3 === 1 ? 0.6 : 0}}`).join('')}${share(to)},100%{opacity:0}}`

const ACTS = [
  // 左邊的程式碼：轉過去打的時候才往上捲，剛好捲完一整頁，接回開頭看不出來。
  `@keyframes t{0%,${share(TURNS.left[0])}{transform:translateY(0)}${share(TURNS.left[1])},100%{transform:translateY(-103px)}}`,
  // 右邊的長條圖：打的時候才跳。
  `@keyframes g{0%,${share(25)}{transform:scaleY(1)}${share(27)}{transform:scaleY(.4)}${share(29)}{transform:scaleY(.9)}${share(31)}{transform:scaleY(.5)}${share(33)},100%{transform:scaleY(1)}}`,
  // 手機：第 3 格右手點下去的時候亮一下。
  `@keyframes p{0%,${share(2.8)}{opacity:.45}${share(3)}{opacity:1;transform:scale(1.25)}${share(8)},100%{opacity:.45}}`,
].join('')

/** 手敲下去的地方，冒出三條短短的線：正面、左邊、右邊。 */
const TAPS = ([[300, 193, 'a'], [189, 158, 'b'], [411, 158, 'c']] as const)
  .map(([x, y, name]) => `<path class="k ${name}" d="M${x - 15} ${y - 5}l-6-6M${x} ${y - 10}v-9M${x + 15} ${y - 5}l6-6"/>`)
  .join('')

/** 晚上螢幕的光打在牆上和地上。 */
const GLOW =
  '<radialGradient id="n"><stop stop-color="#7fb0e6" stop-opacity=".34"/><stop offset="1" stop-color="#7fb0e6" stop-opacity="0"/></radialGradient><ellipse cx="140" cy="80" rx="150" ry="95" fill="url(#n)"/><ellipse cx="460" cy="80" rx="150" ry="95" fill="url(#n)"/>'

/** 後面這層，由後到前：牆和地板、螢幕內容、家具（螢幕是挖空的，前面的主機櫃才擋得住）、主機櫃的燈。 */
export const office = (scene: Scene, phase: Phase): string => {
  const { wall, low, floor, near, dim } = ROOM[phase]
  const glass = (name: Glass, fill = '#080a10') => pane(screens[name], GLASS[name], fill, fill === '' ? 0 : 3, shownOn()[scene][name] ?? '')
  const css = [
    scene === 'busy' ? `${['t', 'g', 'p'].map(name => `.${name}{animation:${name} ${ROUND}ms linear infinite}`).join('')}.q{animation:q .66s step-end infinite}` : '',
    scene === 'nap' ? '' : '.l{animation:q .9s step-end infinite}',
    scene === 'wait' || scene === 'calm' ? '.r{animation:q 1.2s ease-in-out infinite}' : '',
  ].join('')

  return [
    open(600, 250),
    `<style>.g{transform-box:fill-box;transform-origin:bottom}${moving(css)}${scene === 'busy' ? ACTS : ''}@keyframes q{50%{opacity:.25}}</style>`,
    `<defs><linearGradient id="k" x2="0" y2="1"><stop stop-color="${wall}"/><stop offset="1" stop-color="${low}"/></linearGradient><linearGradient id="j" x2="0" y2="1"><stop stop-color="${floor}"/><stop offset="1" stop-color="${near}"/></linearGradient><clipPath id="p"><rect width="600" height="250" rx="22"/></clipPath></defs>`,
    `<g clip-path="url(#p)"><rect width="600" height="${HORIZON}" fill="url(#k)"/><rect y="${HORIZON}" width="600" height="${250 - HORIZON}" fill="url(#j)"/><rect y="${HORIZON - 5}" width="600" height="5" fill="#fff" opacity="${phase === 'night' ? 0.07 : 0.55}"/>`,
    `<image width="600" height="250" preserveAspectRatio="none" ${photo(shade)}/>`,
    phase === 'night' && scene !== 'nap' ? GLOW : '',
    glass('wide_left'),
    glass('wide_right'),
    glass('tablet'),
    glass('phone'),
    `<image width="600" height="250"${dim === '' ? '' : ` style="filter:${dim}"`} ${photo(set)}/>`,
    glass('rack', ''),
    '</g></svg>',
  ].join('')
}

/** 前面這層：踢踢，還有敲下去時冒出來的短線。 */
export const typist = (scene: Scene): string =>
  actor(
    STRIPS[scene],
    scene === 'busy'
      ? {
          css: `.k{opacity:0}${moving(['a', 'b', 'c'].map(name => `.${name}{animation:${name} ${ROUND}ms step-end infinite}`).join(''))}${flicker('a', TURNS.front)}${flicker('b', TURNS.left)}${flicker('c', TURNS.right)}`,
          front: `<g stroke="${CORAL}" stroke-width="3" stroke-linecap="round" fill="none">${TAPS}</g>`,
        }
      : undefined,
  )
