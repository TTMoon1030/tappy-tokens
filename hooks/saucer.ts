import { busy, calm, cheer, nap, wait } from './film/desk'
import { moon, planet, presses, screens, set } from './film/ship'
import { say } from './lang'
import { space, stars } from './space'
import { actor, moving, open, pane, photo, said } from './stage'
import type { Scene } from './stage'

/** 環境之一：玻璃圓頂的飛碟，踢踢坐在裡面操控面板。3D 是先算好的（art/saucer/），窗外和螢幕即時畫。 */

const STRIPS = { busy, wait, cheer, calm, nap }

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
/** 一圈幾毫秒。 */
const ROUND = busy.ms.reduce((n, one) => n + one, 0)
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
const CENTER = [100, 62] as const

/** 每種情況，各面螢幕上顯示什麼。上面有字，字跟著語言換，所以每次重新組。 */
const shownOn = (): Readonly<Record<Scene, Partial<Record<Glass, string>>>> => ({
  busy: { left: chart, right: attitude, scope: radar },
  wait: {
    left: said(say(['等你', '回覆'], ['Your', 'turn']), 52, '#fff', CENTER),
    right: `<g class="r"><circle cx="100" cy="62" r="46" fill="${RED}"/><path d="M100 36v29" stroke="#fff" stroke-width="12" stroke-linecap="round"/><circle cx="100" cy="86" r="7.5" fill="#fff"/></g>`,
    scope: radar,
  },
  cheer: { left: said([say('完成', 'Done')], 76, MINT, CENTER), right: line('M58 64l30 28 54-60', MINT, ' stroke-width="17" stroke-linecap="round" stroke-linejoin="round"'), scope: radar },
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
const flashes = (): { behind: string; css: string } => {
  const names = ['a1', 'a2', 'a3', 'a4', 'a5'] as const
  // 每次按下去的前一格都要寫成全暗，不然瀏覽器會從上一次一路慢慢亮上來。
  const seen = (name: (typeof names)[number]) =>
    `@keyframes ${name}{0%{opacity:0}${TURNS[name].map(at => `${share(Math.max(0, at - 1))}{opacity:0}${share(at + 0.1)}{opacity:1}${share(at + 1.5)}{opacity:.35}${share(at + 2.5)}{opacity:0}`).join('')}100%{opacity:0}}`
  const { front, ignite, right: far } = presses
  const at = ([x, y]: readonly number[], name: string, size: number) => `<ellipse class="k ${name}" cx="${x}" cy="${y}" rx="${size}" ry="${(size * 0.55).toFixed(1)}" fill="url(#s)"/>`

  return {
    behind: `<radialGradient id="s"><stop stop-color="#fff3d6"/><stop offset=".45" stop-color="#ffb765" stop-opacity=".75"/><stop offset="1" stop-color="#ff9a3d" stop-opacity="0"/></radialGradient>${at(front[0], 'a1', 20)}${at(front[1], 'a2', 20)}${at(ignite[0], 'a3', 30)}${at(far[0], 'a4', 20)}${at(far[1], 'a5', 20)}`,
    css: `.k{opacity:0}${moving(names.map(name => `.${name}{animation:${name} ${ROUND}ms linear infinite}`).join(''))}${names.map(seen).join('')}`,
  }
}

/** 後面這層，由後到前：窗外、螢幕內容、駕駛艙。 */
export const cockpit = (scene: Scene): string => {
  const isBusy = scene === 'busy'
  const glass = (Object.keys(GLASS) as Glass[]).map(name =>
    pane(screens[name], GLASS[name], scene === 'nap' ? '#05100e' : 'url(#k)', 14, shownOn()[scene][name] ?? ''),
  )
  const css = [
    isBusy ? `${['b', 'w', 'j', 't', 'g'].map(name => `.${name}{animation:${name} ${ROUND}ms ease-in-out infinite}`).join('')}.v{animation:v ${ROUND}ms linear infinite}` : '',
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
export const pilot = (scene: Scene): string => actor(STRIPS[scene], scene === 'busy' ? flashes() : undefined)
