import type { MoodKind } from '../types'
import { steps } from './robot'

/**
 * 首頁大畫面共用的舞台。每個環境疊成兩張圖：
 * - 後面是房間，完全靜止，而且不管踢踢在做什麼都是同一張，瀏覽器只要畫一次。
 * - 前面是踢踢，和會跟著狀態變的東西（螢幕、燈帶、火焰）。
 *
 * 圖裡只要有一樣東西在動，整張就要重畫；重畫幾次就耗幾次電（2026-12 實測：背景有動的時候，光背景就吃掉一個 CPU 核心的 30%，
 * 靜止的是 0.5%）。所以會動的都放前面，而且一律用 onBeat 跟著踢踢換格的節拍一起換，不要用連續的動畫。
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
  /** 轉身的時候墊在底下的：桌上沒在動的東西，在 bodies 的第幾個。 */
  rest?: number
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

/** 主角那一格放在畫面的哪裡；跟 art/place.py 的 CELL 一致。 */
export const CELL = { x: 160, y: 0 }

/**
 * 把平面的內容貼到 3D 的螢幕上。fill 是底色，空字串就是直接貼上去、不要底。
 * bleed 是畫得比螢幕大多少：多的那一圈會被螢幕的框蓋住，邊緣才不會漏出縫；超過的裁掉。
 */
export const pane = (matrix: readonly number[], [w, h]: readonly [number, number], fill: string, bleed: number, content: string): string => {
  const box = `x="${-bleed}" y="${-bleed}" width="${w + bleed * 2}" height="${h + bleed * 2}"`

  return `<g transform="matrix(${matrix.join(',')})"><svg ${box} viewBox="${-bleed} ${-bleed} ${w + bleed * 2} ${h + bleed * 2}">${fill === '' ? '' : `<rect ${box} fill="${fill}"/>`}${content}</svg></g>`
}

/** 一段會動的東西的 CSS：名字、第幾格變成什麼樣子（沒寫的格子維持上一個）。整圈有 lap 格，每格 beat 毫秒。 */
export const onBeat = (name: string, lap: number, beat: number, looks: readonly (readonly [number, string])[]): string => {
  const stops = looks.map(([at, look]) => `${Number(((at / lap) * 100).toFixed(2))}%{${look}}`).join('')

  return `${moving(`.${name}{animation:${name} ${lap * beat}ms step-end infinite}`)}@keyframes ${name}{${stops}100%{${looks.at(-1)?.[1] ?? ''}}}`
}

/** 慢慢一亮一暗：等你回覆的時候用。一秒只換五次，看起來是呼吸，又不耗電。 */
export const breathe = (name: string): string =>
  onBeat(name, 8, 200, [1, 0.86, 0.62, 0.4, 0.3, 0.4, 0.62, 0.86].map((light, i) => [i, `opacity:${light}`] as const))

/** 等你回覆的紅色驚嘆號，浮在頭的右上方；跟輸入框上方那顆小踢踢用同一個符號。 */
export const alarm =
  '<circle cx="398" cy="44" r="19" fill="#ff4b45" stroke="#fff" stroke-width="3"/><path d="M398 34v11" stroke="#fff" stroke-width="5.4" stroke-linecap="round"/><circle cx="398" cy="53.5" r="3" fill="#fff"/>'

/** 前面這層：踢踢。extra 是跟著他動的東西，例如按下去的亮光：behind 畫在他後面，front 畫在他前面。 */
export const actor = (strip: Strip, extra: { css: string; behind?: string; front?: string }): string => {
  const { width, height, ms, still, loops, image, columns = ms.length, frame, body, rest, bodies, arms } = strip
  const total = ms.reduce((n, one) => n + one, 0)
  const isHeld = (i: number) => (body?.[i] ?? -1) >= 0
  const at = (n: number, across: number) => `translate(${-(n % across) * width}px,${-Math.floor(n / across) * height}px)`
  const away = 'translate(0,999px)'
  const stands = (rest ?? Math.max(...(body ?? [0]))) + 1
  // 三層：不動的身體（轉身時是桌上的東西）、整個人（轉身時）、手。同一張圖裡切換，不會有一格對不上。
  const whole = (i: number) => (isHeld(i) ? away : at(frame?.[i] ?? i, columns))
  const under = (i: number) => (isHeld(i) ? at(body?.[i] ?? 0, stands) : rest === undefined ? away : at(rest, stands))
  const over = (i: number) => (isHeld(i) ? at(frame?.[i] ?? 0, arms?.columns ?? 1) : away)
  const layers = [['f', whole], ...(arms === undefined ? [] : ([['m', under], ['h', over]] as const))] as const
  const reel = (name: string, count: number, across: number, data: string) => `<image class="${name}" width="${width * across}" height="${height * Math.ceil(count / across)}" ${photo(data)}/>`
  const play = ms.length === 1 ? '' : layers.map(([name]) => `.${name}{animation:${name} ${total}ms step-end ${loops === 0 ? 'infinite' : loops}}`).join('')

  return [
    open(600, 250),
    `<style>${layers.map(([name, where]) => `.${name}{transform:${where(still)}}${steps(name, ms, where)}`).join('')}${moving(play)}${extra.css}</style>`,
    '<clipPath id="p"><rect width="600" height="250" rx="22"/></clipPath><g clip-path="url(#p)">',
    extra.behind ?? '',
    `<svg x="${CELL.x}" y="${CELL.y}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    bodies === undefined ? '' : reel('m', stands, stands, bodies),
    reel('f', frame === undefined ? ms.length : frame.filter((_, i) => !isHeld(i)).length, columns, image),
    arms === undefined ? '' : reel('h', arms.count, arms.columns, arms.image),
    '</svg>',
    extra.front ?? '',
    '</g></svg>',
  ].join('')
}
