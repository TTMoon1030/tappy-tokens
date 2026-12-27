import { busy, calm, cheer, nap, set, spots, wait } from './film/kitchen'
import { actor, alarm, breathe, onBeat, open, photo } from './stage'
import type { Scene } from './stage'

/** 環境之二：廚房。cooking 就是「正在做」的意思：踢踢切菜、翻鍋、攪湯；等你的時候關火，做完了端菜上桌。3D 是先算好的（art/kitchen.py）。 */

const STRIPS = { busy, wait, cheer, calm, nap }

type Spot = readonly number[]

const LAP = busy.ms.length
const BEAT = busy.ms.reduce((n, one) => n + one, 0) / LAP

const [[fx = 0, fy = 0] = [], [edge = 0] = [], [, near = 0] = []] = spots.flame as readonly Spot[]

/** 一朵火：底部的寬是 2，高是 1，用的時候再拉長；外面橘色，裡面黃色。 */
const TONGUE = '<g id="i"><path d="M-1 0q-.3-.5 1-1 1.3.5 1 1z" fill="#ff8a3d"/><path d="M-.55 0q-.2-.3.55-.62.75.32.55.62z" fill="#ffd772"/></g>'

/** 爐頭上的一圈火；三張輪流換，每朵高矮不同。先畫遠的，再畫近的。 */
const fire = (n: number): string =>
  Array.from({ length: 9 }, (_, i) => (i * Math.PI * 2) / 9 - Math.PI / 2)
    .map((a, i) => ({ x: fx + Math.cos(a) * (edge - fx), y: fy + Math.sin(a) * (near - fy), tall: 7.5 + ((i * 5 + n * 4) % 7) * 0.75 }))
    .sort((a, b) => a.y - b.y)
    .map(({ x, y, tall }) => `<use href="#i" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})scale(2.9 ${tall})"/>`)
    .join('')

/** 三張火一張亮兩格；一圈剛好是整數次，接回開頭看不出來。 */
const TURNS = 6
const FLAMES = [0, 1, 2].map(n => onBeat(`f${n}`, TURNS, BEAT, [0, 1, 2].map(k => [k * 2, `opacity:${k === n ? 1 : 0}`] as const))).join('')

const [[sx = 0, sy = 0] = [], [, high = 0] = []] = spots.steam as readonly Spot[]

/** 湯鍋的蒸氣：兩團軟軟的白霧慢慢往上，邊升邊散開。 */
const steam =
  '<radialGradient id="q"><stop stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>' +
  [['u', -5], ['v', 6]].map(([name, x]) => `<g transform="translate(${sx + Number(x)} ${sy})"><ellipse class="${name}" rx="11" ry="9" fill="url(#q)"/></g>`).join('')

const RISE = 12
const puff = (name: string, from: number): string =>
  onBeat(name, RISE, (LAP * BEAT) / RISE, Array.from({ length: RISE }, (_, i) => {
    const way = ((i + from) % RISE) / RISE

    return [i, `opacity:${(Math.sin(way * Math.PI) * 0.9).toFixed(2)};transform:translateY(${(way * (high - sy) * 0.8).toFixed(1)}px) scale(${(0.7 + way * 0.8).toFixed(2)})`] as const
  }))

const [[tx = 0, ty = 0] = [], [rim = 0] = []] = spots.timer as readonly Spot[]

/** 計時器上的燈。 */
const lamp = (color: string): string =>
  `<g class="r"><circle cx="${tx}" cy="${ty}" r="${(rim - tx) * 3}" fill="${color}" opacity=".35"/><circle cx="${tx}" cy="${ty}" r="${(rim - tx) * 1.05}" fill="${color}"/></g>`

/** 後面這層：廚房，完全不動。 */
export const kitchen = (): string =>
  `${open(600, 250)}<clipPath id="p"><rect width="600" height="250" rx="22"/></clipPath><image width="600" height="250" clip-path="url(#p)" ${photo(set)}/></svg>`

const SHOWN: Readonly<Record<Scene, { css: string; behind?: string; front?: string }>> = {
  busy: {
    css: `.f1,.f2,.u,.v{opacity:0}${FLAMES}${puff('u', 0)}${puff('v', RISE / 2)}`,
    behind: `<defs>${TONGUE}</defs>` + [0, 1, 2].map(n => `<g class="f${n}">${fire(n)}</g>`).join(''),
    front: steam,
  },
  wait: { css: breathe('r'), front: lamp('#ff4b45') + alarm },
  cheer: { css: '', front: lamp('#43e08c') },
  calm: { css: '' },
  nap: { css: '' },
}

/** 前面這層：火、踢踢和他手上的東西、蒸氣。 */
export const cook = (scene: Scene): string => actor(STRIPS[scene], SHOWN[scene])
