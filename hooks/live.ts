import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Conversation, LiveRow, Mood, MoodKind } from '../types'
import { ownTitle } from './titles'

/**
 * 一隻看全部：每個對話把自己在做什麼寫成一張小紙條，放在 tappy-tokens/live/，別的對話就看得到。
 * 只留在這台電腦。閒著的對話不寫；關掉或當掉的，紙條過期就不算。
 */
const others = atom({ plugin: 'tappy-tokens', key: 'others' } as const, [], { shape: 'others-1' })

const MINUTE = 60_000

/** 還在跑的對話每分鐘報一次平安，超過這麼久沒更新就當作已經關掉。 */
const LOST = 2.5 * MINUTE

/** 做完的事再顯示這麼久。 */
const FRESH = 5 * MINUTE

/** 過期這麼久的紙條順手清掉。 */
const OLD = 60 * MINUTE

const isBusy = (kind: MoodKind): boolean => kind === 'think' || kind === 'work' || kind === 'wait'

/** 這個對話上次寫出去的紙條。 */
let mine: LiveRow | undefined

/** 讀過的紙條，沒變就不重讀。 */
const known = new Map<string, { mtimeMs: number; row: LiveRow | undefined }>()

const folderOf = (home: string): string => `${home}/tappy-tokens/live`

export async function readOthers($: EngineInterface): Promise<LiveRow[]> {
  return read($, others)
}

/** 收回這個對話的紙條。 */
export async function leave($: EngineInterface, home: string): Promise<void> {
  if (mine === undefined) {
    return
  }

  const { id } = mine
  mine = undefined
  await $.fs.remove(`${folderOf(home)}/${id}.json`).catch(() => undefined)
}

/** 狀態有變就更新紙條；沒變的話，還在跑的每分鐘報一次平安。 */
export async function share(
  $: EngineInterface,
  home: string,
  { id, folder, tasks }: Conversation,
  { kind, note, helpers }: Mood,
): Promise<void> {
  const task = tasks.at(-1)

  if (home === '' || task === undefined || kind === 'sleep') {
    return leave($, home)
  }

  if (kind === 'idle') {
    // 做完的留著讓別人看到，被中斷的就收掉。
    return mine !== undefined && isBusy(mine.kind) ? leave($, home) : undefined
  }

  const at = await $.clock.now()
  // 每一步都會先想再做，「想一想」不用特別寫一次。
  const isSame =
    mine !== undefined &&
    mine.id === id &&
    mine.task.id === task.id &&
    mine.helpers === helpers &&
    ((mine.kind === kind && mine.note === note) || (kind === 'think' && mine.kind === 'work'))

  if (isSame && mine !== undefined && (at - mine.at < MINUTE || !isBusy(kind))) {
    return
  }

  const title = (await ownTitle($, home, id, at)) ?? tasks[0]?.title ?? task.title
  mine = { id, title, folder, kind, note, helpers, at, task }
  await $.fs.write(`${folderOf(home)}/${id}.json`, JSON.stringify(mine)).catch(() => undefined)
}

const KINDS: readonly unknown[] = ['idle', 'think', 'work', 'wait', 'done', 'oops', 'sleep'] satisfies readonly MoodKind[]

/** 別的對話可能是別的版本；看不懂它在做什麼，就當作沒看到。 */
const parse = (text: string): LiveRow | undefined => {
  try {
    const row = JSON.parse(text) as LiveRow

    return typeof row.id === 'string' && typeof row.at === 'number' && KINDS.includes(row.kind) && row.task ? row : undefined
  } catch {
    return undefined
  }
}

/** 等你的排最前面，再來是還在跑的，最後是剛做完的。 */
const rank = ({ kind }: LiveRow): number => (kind === 'wait' ? 0 : isBusy(kind) ? 1 : 2)

/** 看看別的對話在做什麼；真的有變才更新畫面。 */
export async function lookAround($: EngineInterface, home: string, self: string): Promise<void> {
  const folder = folderOf(home)

  if (home === '' || !(await $.fs.exists(folder))) {
    return
  }

  const now = await $.clock.now()
  const found: LiveRow[] = []

  for (const { name, mtimeMs } of await $.fs.list(folder)) {
    if (!name.endsWith('.json') || name === `${self}.json`) {
      continue
    }

    const path = `${folder}/${name}`
    const last = known.get(path)
    const row =
      last?.mtimeMs === mtimeMs ? last.row : parse(await $.fs.read(path).catch(() => ''))
    known.set(path, { mtimeMs, row })
    const age = now - (row?.at ?? mtimeMs)

    if (age > OLD) {
      known.delete(path)
      await $.fs.remove(path).catch(() => undefined)
    } else if (row !== undefined && age < (isBusy(row.kind) ? LOST : FRESH)) {
      found.push(row)
    }
  }

  found.sort((a, b) => rank(a) - rank(b) || a.task.startedAt - b.task.startedAt)

  if (JSON.stringify(found) !== JSON.stringify(await read($, others))) {
    await update($, others, () => found)
  }
}

/** 別的對話裡，等你的和還在跑的各有哪些。 */
export const tally = (rows: readonly LiveRow[]) => ({
  waiting: rows.filter(row => row.kind === 'wait'),
  running: rows.filter(row => row.kind !== 'wait' && isBusy(row.kind)),
})
