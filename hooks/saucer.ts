import { busy, calm, cheer, nap, set, spots, wait } from './film/saucer'
import { actor, alarm, breathe, onBeat, open, photo } from './stage'
import type { Scene } from './stage'

/** 環境之一：飛碟。圓頂窗外是不動的星空，踢踢按按鍵、推油門、轉旋鈕。沒有螢幕，狀態用牆上那條燈帶和大按鈕表示。3D 是先算好的（art/saucer.py）。 */

const STRIPS = { busy, wait, cheer, calm, nap }

const CORAL = '#ff7a50'
const RED = '#ff4b45'
const MINT = '#43e08c'

type Spot = readonly number[]

const [left, right] = [spots.strip_left, spots.strip_right].map(one => `M${one.filter((_, i) => i % 3 === 0).map(([x = 0, y = 0]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`) as [string, string]
const [[, top = 0] = [], [, bottom = 0] = []] = spots.strip_thick as readonly Spot[]

/** 燈帶亮成某個顏色：底下一片很淡的光打在牆上，加上實心的線。 */
const strip = (color: string, name: string): string =>
  `<defs><path id="t" d="${left}${right}"/></defs><g class="${name}" fill="none" stroke="${color}"><use href="#t" y="${((bottom - top) * 0.9).toFixed(1)}" stroke-width="${((bottom - top) * 3).toFixed(1)}" opacity=".22"/><use href="#t" stroke-width="${(bottom - top).toFixed(1)}"/></g>`

const [[bx = 0, by = 0] = [], [edge = 0] = [], [, near = 0] = []] = spots.button as readonly Spot[]

/** 大按鈕亮起來：外面一圈光，中間不蓋住。 */
const button = (color: string, name: string): string =>
  `<g class="${name}"><ellipse cx="${bx}" cy="${by + 3}" rx="${(edge - bx) * 1.75}" ry="${(near - by) * 2.1}" fill="${color}" opacity=".35"/><ellipse cx="${bx}" cy="${by}" rx="${edge - bx}" ry="${near - by}" fill="${color}"/></g>`

/** 六個按鍵：先後排、再前排，由左到右。 */
const keys = (spots.keys as readonly Spot[])
  .map(([x = 0, y = 0], i) => `<rect class="k${i}" x="${x - 7.2}" y="${y - 3.6}" width="14.4" height="6.6" rx="2" fill="${CORAL}"/>`)
  .join('')

/** 哪一格敲到哪個鍵，跟 art/saucer.py 的 LEFT、RIGHT 一致；手拿開之後還會亮一下。 */
const HITS = [[3, 0], [6, 1], [8, 3], [1, 2], [10, 5]] as const
const LAP = busy.ms.length
const BEAT = busy.ms.reduce((n, one) => n + one, 0) / LAP
const beat = (name: string, looks: readonly (readonly [number, string])[]) => onBeat(name, LAP, BEAT, looks)
const flash = (name: string, at: number, stay: number): string =>
  beat(name, [[0, 'opacity:0'], [at, 'opacity:1'], [at + stay, 'opacity:.5'], [at + stay + 1, 'opacity:0']])

/** 後面這層：飛碟裡面和窗外的星空，完全不動。 */
export const saucer = (): string =>
  `${open(600, 250)}<clipPath id="p"><rect width="600" height="250" rx="22"/></clipPath><image width="600" height="250" clip-path="url(#p)" ${photo(set)}/></svg>`

const LIGHTS: Readonly<Record<Scene, { css: string; behind: string; front?: string }>> = {
  busy: {
    // 推油門的時候燈帶跟著變亮；按大按鈕，按鈕亮。
    css: `[class^=k]{opacity:0}${HITS.map(([at, key]) => flash(`k${key}`, at, 3)).join('')}${flash('b', 5, 4)}${beat('s', [[0, 'opacity:0'], [19, 'opacity:.3'], [20, 'opacity:.65'], [21, 'opacity:1'], [24, 'opacity:.65'], [25, 'opacity:.3'], [26, 'opacity:0']])}.b,.s{opacity:0}`,
    behind: strip(CORAL, 's') + keys + button(CORAL, 'b'),
  },
  wait: { css: breathe('r'), behind: strip(RED, 'r') + button(RED, 'r'), front: alarm },
  cheer: { css: '', behind: strip(MINT, 's') },
  calm: { css: '', behind: '' },
  nap: { css: '', behind: '' },
}

/** 前面這層：燈、踢踢，和他手上在操作的東西。 */
export const pilot = (scene: Scene): string => actor(STRIPS[scene], LIGHTS[scene])
