import type { MoodKind } from '../types'
import * as done from './film/done'
import * as idle from './film/idle'
import * as oops from './film/oops'
import * as read from './film/read'
import * as sleep from './film/sleep'
import * as team from './film/team'
import * as think from './film/think'
import * as tired from './film/tired'
import * as type from './film/type'
import * as wait from './film/wait'

/**
 * 主角：一塊會發光的珊瑚色瓷器，一體成形，臉上只有兩顆發光的眼睛。任務一跑就在幾台裝置間瘋狂打字。
 * 3D 是先算好的（art/ 裡的 Blender 模型），這裡只播放：一條長圖，用 CSS 一格一格切換，
 * 所以執行時不跑 3D，也不用計時器重畫。本週額度的電池是即時畫上去的：平常在肚子上，有桌子或平板時在那上面。
 */

/** 一段拍好的動作：每格的時間，以及肚子螢幕在那一格的位置。 */
export type Reel = {
  size: number
  /** 不播動畫時停在哪一格。 */
  still: number
  /** 播幾次；0 是一直播。 */
  loops: number
  ms: readonly number[]
  image: string
  /** 肚子螢幕：把 100×56 的平面貼上去的矩陣。 */
  belly: readonly (readonly number[])[]
}

/** 寫檔案和跑指令演同一段：都是在幾台裝置間瘋狂打字。 */
const FILMS = { done, idle, oops, read, sleep, team, think, tired, type, wait, write: type }

export type Film = keyof typeof FILMS

export type Robot = {
  kind: MoodKind
  /** 正在做什麼，例如「寫檔案」；決定拿什麼道具。 */
  note: string
  helpers: number
  /** 本週額度還剩的比例，0 到 1；不是用訂閱登入就沒有。 */
  left: number | undefined
  /** 步調的顏色，用在額度電池。 */
  tone: string
}

const READING = /^(讀資料|查資料|看網頁|看說明)$/

/** 這個狀態播哪一段。 */
export const filmOf = ({ kind, note, helpers, left }: Omit<Robot, 'tone'>): Film => {
  if (kind === 'idle') {
    return left !== undefined && left < 0.2 ? 'tired' : 'idle'
  }

  if ((kind === 'think' || kind === 'work') && (helpers > 0 || note === '派小幫手')) {
    return 'team'
  }

  if (kind === 'work') {
    return READING.test(note) ? 'read' : note === '寫檔案' ? 'write' : 'type'
  }

  return kind
}

/** 額度電池：十格，亮著的是剩下的。只用圖形，不寫數字，旁邊本來就有字。底是深色的，才不會跟珊瑚色的肚子混在一起。 */
const gauge = (left: number, tone: string): string => {
  const on = Math.max(1, Math.round(left * 10))

  return '<rect x="1" y="15" width="94" height="26" rx="8" fill="#17191f"/><rect x="95.5" y="23" width="4" height="10" rx="2" fill="#17191f"/>' + Array.from(
    { length: 10 },
    (_, i) =>
      `<rect x="${6 + i * 8.6}" y="20" width="6.6" height="16" rx="2" fill="${i < on ? tone : '#3b404b'}"/>`,
  ).join('')
}

/** 每格停留的時間換成 CSS 的百分比，一格一格跳，不補中間。 */
export const steps = (name: string, ms: readonly number[], at: (frame: number) => string): string => {
  const total = ms.reduce((n, one) => n + one, 0)
  let passed = 0
  const stops = ms.map((one, i) => {
    const stop = `${((passed / total) * 100).toFixed(2)}%{transform:${at(i)}}`
    passed += one

    return stop
  })

  return `@keyframes ${name}{${stops.join('')}100%{transform:${at(ms.length - 1)}}}`
}

export const robot = (state: Robot, size: number): string => {
  const reel = FILMS[filmOf(state)].big
  const { size: s, ms, still, loops, image } = reel
  const total = ms.reduce((n, one) => n + one, 0)
  const film = (i: number) => `translate(${-i * s}px,0)`
  const belly = (i: number) => `matrix(${reel.belly[i]?.join(',')})`
  const play = ms.length > 1 ? `${total}ms step-end ${loops === 0 ? 'infinite' : loops}` : ''
  const meter = state.left === undefined ? '' : gauge(state.left, state.tone)

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${s} ${s}">`,
    `<style>.f{transform:${film(still)}}.b{transform:${belly(still)}}`,
    play === ''
      ? ''
      : `@media (prefers-reduced-motion:no-preference){.f{animation:f ${play}}.b{animation:b ${play}}}${steps('f', ms, film)}${steps('b', ms, belly)}`,
    '</style>',
    `<image class="f" width="${s * ms.length}" height="${s}" href="data:image/avif;base64,${image}"/>`,
    `<g class="b">${meter}</g>`,
    '</svg>',
  ].join('')
}

/** 終端機不能畫圖，用文字臉。 */
export const FACES: Readonly<Record<MoodKind, string>> = {
  idle: '[•‿•]',
  think: '[•.•]',
  work: '[•_•]',
  wait: '[°o°]!',
  done: '[^_^]',
  oops: '[x_x]',
  sleep: '[-_-]z',
}
