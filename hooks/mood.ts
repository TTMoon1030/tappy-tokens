import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Mood, MoodKind } from '../types'

/** 踢踢現在的狀態：在做什麼、是不是在等你。 */
const mood = atom(
  { plugin: 'tappy-tokens', key: 'mood' } as const,
  { kind: 'idle', note: '', since: 0, helpers: 0 },
  { shape: 'mood-1' },
)

/** 完成或出錯的表情停多久。 */
const CHEER = 8_000

/** 這麼久沒事就睡著，連眨眼都省下來。 */
const SLEEPY = 5 * 60_000

/** 正在跑的子代理。 */
const helpers = new Set<string>()

export async function readMood($: EngineInterface): Promise<Mood> {
  return read($, mood)
}

export async function feel($: EngineInterface, kind: MoodKind, note = ''): Promise<void> {
  const since = await $.clock.now()
  await update($, mood, held => ({ ...held, kind, note, since }))
}

/**
 * 剛載入時的樣子。事情做到一半換成新版的話，接著原本的狀態，不要變回待命；
 * 小幫手的名單跟著舊程式不見了，從零數起。
 */
export async function wakeUp($: EngineInterface, isRunning: boolean): Promise<void> {
  const { kind } = await read($, mood)

  if (isRunning && (kind === 'think' || kind === 'work' || kind === 'wait')) {
    await update($, mood, held => ({ ...held, helpers: 0 }))
  } else {
    await feel($, 'idle')
  }
}

/** 一輪結束：開心或難過一下，再回到待命。 */
export async function settleMood($: EngineInterface, kind: 'done' | 'oops' | 'idle'): Promise<void> {
  await feel($, kind)

  if (kind === 'idle') {
    return
  }

  const { since } = await read($, mood)

  $.clock.after(CHEER, () => {
    // 這段時間裡如果又開始做別的事，就不要蓋掉。
    update($, mood, held => (held.since === since ? { ...held, kind: 'idle' as const } : held)).catch(
      () => undefined,
    )
  })
}

/** 等你處理時舉手；處理完回到原本在做的事，整個停下來就把手放下。 */
export async function followSession(
  $: EngineInterface,
  status: 'busy' | 'waiting' | 'idle',
): Promise<void> {
  const held = await read($, mood)

  if (status === 'waiting') {
    await feel($, 'wait', held.note)
  } else if (held.kind === 'wait' && status === 'idle') {
    await feel($, 'idle')
  } else if (held.kind === 'wait') {
    await feel($, held.note === '' ? 'think' : 'work', held.note)
  }
}

export async function countHelper(
  $: EngineInterface,
  agentId: string,
  isRunning: boolean,
): Promise<void> {
  if (isRunning) {
    helpers.add(agentId)
  } else {
    helpers.delete(agentId)
  }

  await update($, mood, held => ({ ...held, helpers: helpers.size }))
}

export async function dozeOff($: EngineInterface): Promise<void> {
  const held = await read($, mood)

  if (held.kind === 'idle' && (await $.clock.now()) - held.since > SLEEPY) {
    await feel($, 'sleep')
  }
}

const NOTES: readonly (readonly [RegExp, string])[] = [
  [/^(Read|Grep|Glob|NotebookRead)$/, '讀資料'],
  [/^(Edit|Write|NotebookEdit)$/, '寫檔案'],
  [/^(Bash|PowerShell)$/, '跑指令'],
  [/^Web|search/i, '查資料'],
  [/^(Agent|Workflow)$/, '派小幫手'],
  [/browser|chrome/i, '看網頁'],
  [/^Skill$/, '看說明'],
]

/** 用工具的名字說出正在做什麼；一次叫好幾個時，說第一個認得的。 */
export const noteOf = (tools: readonly string[]): string => {
  for (const tool of tools) {
    const note = NOTES.find(([pattern]) => pattern.test(tool))?.[1]

    if (note !== undefined) {
      return note
    }
  }

  return '用工具'
}
