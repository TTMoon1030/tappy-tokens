import type { MoodKind } from '../types'
import { steps } from './robot'

/**
 * 首頁大畫面共用的舞台：播一段拍好的踢踢、把內容貼到 3D 的螢幕上。
 * 每個環境（saucer.ts 的飛碟、office.ts 的辦公室）疊成兩張圖：後面是房間，前面是踢踢；一張圖有字數上限，分開才放得下高解析度。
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

export const moving = (css: string): string =>
  `@media (prefers-reduced-motion:no-preference){${css}}`

export const open = (width: number, height: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`

export const photo = (data: string): string => `href="data:image/avif;base64,${data}"`

export type Scene = 'busy' | 'wait' | 'cheer' | 'calm' | 'nap'

/** 跑任務就忙個不停，等你就停手揮手，做完就歡呼。 */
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

/** 主角那一格放在畫面的哪裡；跟 art/saucer/film.py、art/office.py 的 CELL 一致。 */
export const CELL = { x: 160, y: 0 }

/**
 * 把平面的內容貼到 3D 的螢幕上。fill 是底色，空字串就是直接貼上去、不要底。
 * bleed 是畫得比螢幕大多少：多的那一圈會被螢幕的框蓋住，邊緣才不會漏出縫；超過的裁掉。
 */
export const pane = (matrix: readonly number[], [w, h]: readonly [number, number], fill: string, bleed: number, content: string): string => {
  const box = `x="${-bleed}" y="${-bleed}" width="${w + bleed * 2}" height="${h + bleed * 2}"`

  return `<g transform="matrix(${matrix.join(',')})"><svg ${box} viewBox="${-bleed} ${-bleed} ${w + bleed * 2} ${h + bleed * 2}">${fill === '' ? '' : `<rect ${box} fill="${fill}"/>`}${content}</svg></g>`
}

/** 螢幕上的字；rows 是一行一行，center 是正中間。 */
export const said = (rows: readonly string[], size: number, fill: string, [x, y]: readonly [number, number]): string =>
  `<g font-family="'Microsoft JhengHei UI','PingFang TC',sans-serif" font-size="${size}" font-weight="700" text-anchor="middle" fill="${fill}">${rows.map((row, i) => `<text x="${x}" y="${Math.round(y + size * (0.36 + (i - (rows.length - 1) / 2) * 1.04))}">${row}</text>`).join('')}</g>`

/** 前面這層：踢踢。extra 是跟著他動的東西，例如按下去的亮光：behind 畫在他後面，front 畫在他前面。 */
export const actor = (strip: Strip, extra: { css: string; behind?: string; front?: string } = { css: '' }): string => {
  const { width, height, ms, still, loops, image, columns = ms.length, frame, body, bodies, arms } = strip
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
  const play = [
    ms.length === 1 ? '' : layers.map(([name]) => `.${name}{animation:${name} ${total}ms step-end ${loops === 0 ? 'infinite' : loops}}`).join(''),
  ].join('')

  return [
    open(600, 250),
    `<style>${layers.map(([name, where]) => `.${name}{transform:${where(still)}}${steps(name, ms, where)}`).join('')}${moving(play)}${extra.css}</style>`,
    '<clipPath id="p"><rect width="600" height="250" rx="22"/></clipPath><g clip-path="url(#p)">',
    extra.behind ?? '',
    `<svg x="${CELL.x}" y="${CELL.y}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    reel('f', frame === undefined ? ms.length : frame.filter((_, i) => !isHeld(i)).length, columns, image),
    bodies === undefined ? '' : reel('m', 3, 3, bodies),
    arms === undefined ? '' : reel('h', arms.count, arms.columns, arms.image),
    '</svg>',
    extra.front ?? '',
    '</g></svg>',
  ].join('')
}
