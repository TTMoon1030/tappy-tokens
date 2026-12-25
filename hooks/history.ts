import type { EngineInterface } from 'claude-code'

import type {
  Conversation,
  Day,
  Importing,
  Look,
  Past,
  PastRow,
  PastTotal,
  Task,
  ThisWeek,
  Viewed,
  WeekRow,
} from '../types'
import { startOfDay } from './format'
import { inBasis, weekFraction } from './plans'
import { asSonnet, costOf, freshOf, spendOfTask, tokensOf } from './tally'
import { titlesOf } from './titles'
import { SCHEDULED, createReader } from './transcript'

const DAY = 86_400_000

/**
 * 一次讀 3 MB；引擎一次最多給 4 MB。
 * 讀多少沒有上限：最大的那幾個對話有好幾 GB，但用量也幾乎都在它們身上，跳過就會嚴重少算。
 */
const CHUNK = 3 * 1024 * 1024

/** 從對話紀錄檔的位置推出 Claude Code 的設定資料夾；沒有留紀錄的對話是空字串。 */
export const homeOf = (transcriptPath: string): string =>
  /^(.+)[\\/]projects[\\/][^\\/]+[\\/][^\\/]+$/.exec(transcriptPath)?.[1] ?? ''

export const folderName = (path: string): string =>
  path.split(/[\\/]/).filter(Boolean).at(-1) ?? ''

const fileOf = (home: string, id: string): string => `${home}/tappy-tokens/${id}.json`

export async function save($: EngineInterface, home: string, held: Conversation): Promise<void> {
  await $.fs.write(fileOf(home, held.id), JSON.stringify({ version: 1, ...held }))
  known.delete(fileOf(home, held.id))
}

async function load($: EngineInterface, path: string): Promise<Conversation | undefined> {
  try {
    const { version, ...held } = JSON.parse(await $.fs.read(path)) as Conversation & {
      version: number
    }

    // 上次做到一半就被關掉的任務，不會再繼續跑。
    return version === 1
      ? { ...held, tasks: held.tasks.map(task => ({ ...task, runningSince: null })) }
      : undefined
  } catch {
    return undefined
  }
}

export async function loadSaved(
  $: EngineInterface,
  home: string,
  id: string,
): Promise<Conversation | undefined> {
  return (await $.fs.exists(fileOf(home, id))) ? load($, fileOf(home, id)) : undefined
}

/** 一行一行餵給 read。每次都從上一段最後一個換行接著讀，中文字才不會被切成兩半。 */
async function eachLine(
  $: EngineInterface,
  path: string,
  size: number,
  read: (line: string) => void,
) {
  const encoder = new TextEncoder()
  let offset = 0
  let isInsideHugeLine = false

  while (offset < size) {
    const text = await $.fs.read(path, { offset, length: CHUNK })
    const isLast = offset + CHUNK >= size
    const end = isLast ? text.length : text.lastIndexOf('\n') + 1
    // 從字的中間開始讀的話，切斷的每個位元組會變成一個 �，而 � 自己要三個位元組。
    const broken = /^\uFFFD*/.exec(text)?.[0].length ?? 0

    if (end === 0) {
      // 整段都沒有換行：是夾帶圖片的超長行，裡面不會有用量，跳過。
      isInsideHugeLine = true
      offset += CHUNK
      continue
    }

    const start = isInsideHugeLine ? text.indexOf('\n') + 1 : 0
    text.slice(start, end).split('\n').forEach(read)
    isInsideHugeLine = false
    offset += isLast ? CHUNK : encoder.encode(text.slice(0, end)).length - 2 * broken
  }
}

type Log = { path: string; size: number }

export type Found = { tasks: Task[]; note: string; folder: string }

async function listLogs($: EngineInterface, folder: string): Promise<Log[]> {
  if (!(await $.fs.exists(folder))) {
    return []
  }

  const entries = await $.fs.list(folder)
  const nested = await Promise.all(
    entries.map(entry =>
      entry.kind === 'dir'
        ? listLogs($, `${folder}/${entry.name}`)
        : entry.name.endsWith('.jsonl')
          ? [{ path: `${folder}/${entry.name}`, size: entry.size }]
          : [],
    ),
  )

  return nested.flat()
}

/** 從對話紀錄檔補算 before 之前的任務。 */
export async function backfill(
  $: EngineInterface,
  transcriptPath: string,
  before: number,
): Promise<Found> {
  if (!(await $.fs.exists(transcriptPath))) {
    return { tasks: [], note: '', folder: '' }
  }

  const { size } = await $.fs.stat(transcriptPath)
  const reader = createReader(before)
  await eachLine($, transcriptPath, size, reader.main)

  const logs = await listLogs($, `${transcriptPath.replace(/\.jsonl$/, '')}/subagents`)

  for (const log of logs) {
    await eachLine($, log.path, log.size, reader.agent())
  }

  return { tasks: reader.tasks(), folder: folderName(reader.cwd()), note: '' }
}

/** 一段對話的合計。 */
export const totalOf = (task: Task, look: Look): PastTotal => {
  const spend = spendOfTask(task)

  return {
    usd: costOf(inBasis(task, look)),
    share: weekFraction(task, look),
    tokens: tokensOf(spend),
    fresh: freshOf(spend),
  }
}

/** 子代理用掉多少，和換成 Sonnet 單價可以少多少。 */
const helpersOf = (task: Task, look: Look): Pick<ThisWeek, 'helpers' | 'saving'> => {
  const only = { ...task, main: {}, other: 0 }
  const usd = costOf(only)
  const { tokens, share, usd: paid } = totalOf(only, look)
  const cheap = Object.entries(task.agents).reduce((n, [model, spend]) => n + asSonnet(model, spend), 0)

  return {
    helpers: { tokens, share, usd: paid },
    saving: usd > 0 ? share * (1 - cheap / usd) : 0,
  }
}

type Paid = PastTotal & {
  conversation: string
  title: string
  at: number
  helpers: ThisWeek['helpers']
  saving: number
}

export const add = (all: readonly PastTotal[]): PastTotal => ({
  usd: all.reduce((n, one) => n + one.usd, 0),
  share: all.reduce((n, one) => n + one.share, 0),
  tokens: all.reduce((n, one) => n + one.tokens, 0),
  fresh: all.reduce((n, one) => n + one.fresh, 0),
})

/** 分支出來的對話會把前文抄一份，同一次任務只能算一次錢。 */
const withoutCopies = (paid: readonly Paid[]): Paid[] =>
  [...paid]
    .sort((a, b) => a.at - b.at)
    .filter(
      (one, index, all) =>
        !all
          .slice(Math.max(0, index - 20), index)
          .some(
            other =>
              other.conversation !== one.conversation &&
              other.title === one.title &&
              one.at - other.at < 10_000,
          ),
    )

/** 讀過的存檔先記著，沒變動就不重讀；面板開著時每 15 秒會來一次。 */
const known = new Map<string, { mtimeMs: number; held: Conversation | undefined }>()

async function loadKnown(
  $: EngineInterface,
  path: string,
  mtimeMs: number,
): Promise<Conversation | undefined> {
  const last = known.get(path)

  if (last?.mtimeMs === mtimeMs) {
    return last.held
  }

  const held = await load($, path)
  known.set(path, { mtimeMs, held })

  return held
}

/** 紀錄比存檔新這麼多，代表有一段是在沒裝面板的地方跑的。 */
const STALE = 2 * 60_000

/**
 * 把最近 30 天、面板還沒記過的對話，從對話紀錄補算進來；記過但有缺的也重算。
 * 一個一個來，每做完一個回報一次進度。
 * @param self 目前這個對話，它自己會補，不用管。
 * @param isRepair 只補有缺的，沒記過的不碰。
 */
export async function importOld(
  $: EngineInterface,
  home: string,
  now: number,
  self: string,
  isRepair: boolean,
  report: (progress: Importing) => Promise<unknown>,
): Promise<number> {
  const projects = (await $.fs.list(`${home}/projects`)).filter(entry => entry.kind === 'dir')
  const logs = await Promise.all(
    projects.map(async ({ name }) =>
      (await $.fs.list(`${home}/projects/${name}`))
        .filter(entry => entry.name.endsWith('.jsonl') && entry.mtimeMs > now - 30 * DAY)
        .map(entry => ({ ...entry, path: `${home}/projects/${name}/${entry.name}` })),
    ),
  )
  const saved = new Map(
    ((await $.fs.exists(`${home}/tappy-tokens`)) ? await $.fs.list(`${home}/tappy-tokens`) : []).map(
      entry => [entry.name, entry.mtimeMs],
    ),
  )
  const missing: { path: string; id: string; held: Conversation | undefined }[] = []

  for (const { name, path, mtimeMs } of logs.flat()) {
    const id = name.replace(/\.jsonl$/, '')
    const savedAt = saved.get(`${id}.json`)

    if (savedAt === undefined) {
      if (!isRepair) {
        missing.push({ path, id, held: undefined })
      }
    } else if (id !== self) {
      const held = await loadKnown($, fileOf(home, id), savedAt)

      if (held !== undefined && (held.note !== '' || mtimeMs > savedAt + STALE)) {
        missing.push({ path, id, held })
      }
    }
  }

  for (const [done, log] of missing.entries()) {
    await report({ done, total: missing.length })
    // 讀不到的就跳過，不要讓一個壞檔擋住其他的。
    const found = await backfill($, log.path, now).catch(() => undefined)

    if (found === undefined || found.tasks.length === 0) {
      continue
    }

    if (log.held !== undefined) {
      await save($, home, {
        ...log.held,
        tasks: withFoundTasks(log.held.tasks, found.tasks, now),
        note: '',
      })
    } else if (!(await $.fs.exists(fileOf(home, log.id)))) {
      await save($, home, { id: log.id, ...found, isImported: true })
    }
  }

  return missing.length
}

/** 存檔資料夾的指紋：沒變就代表沒有新用量，不必重算。 */
export async function stampOf($: EngineInterface, home: string): Promise<string> {
  const folder = `${home}/tappy-tokens`
  const entries = (
    home !== '' && (await $.fs.exists(folder)) ? await $.fs.list(folder) : []
  ).filter(entry => entry.name.endsWith('.json'))

  return `${entries.length}:${Math.max(0, ...entries.map(entry => entry.mtimeMs))}`
}

/** 「所有對話」整頁都只看最近 30 天，清單和上面的合計才對得起來。 */
const recentTasks = (tasks: readonly Task[], now: number): Task[] =>
  tasks.filter(task => task.startedAt > now - 30 * DAY)

/** 兩邊開始的時間差這麼多以內，又是同一個標題，就是同一次任務。 */
const SAME = 2 * 60_000

/** 沒有分階段的任務，從重新讀出來的結果裡找同一次，把階段補上；找不到就記成空的，不再找。 */
export const withFoundStages = (tasks: readonly Task[], found: readonly Task[]): Task[] =>
  tasks.map(task => {
    if (task.stages !== undefined) {
      return task
    }

    const same = found.find(
      one => one.title === task.title && Math.abs(one.startedAt - task.startedAt) < SAME,
    )

    return { ...task, stages: same?.stages ?? [] }
  })

/**
 * 用重新讀出來的任務補上存檔缺的。同一次任務留用量多的那份：即時記到的可能少一段，
 * 剛做完的紀錄也可能還沒寫完。until 之後才開始的只有存檔有，照留。
 */
export const withFoundTasks = (
  tasks: readonly Task[],
  found: readonly Task[],
  until: number,
): Task[] => {
  if (found.length === 0) {
    return [...tasks]
  }

  const used = new Set<Task>()
  const merged = found.map(one => {
    const same = tasks.find(
      task =>
        !used.has(task) &&
        task.title === one.title &&
        Math.abs(one.startedAt - task.startedAt) < SAME,
    )

    if (same === undefined) {
      return one
    }

    used.add(same)

    return tokensOf(spendOfTask(same)) >= tokensOf(spendOfTask(one))
      ? { ...same, stages: same.stages?.length ? same.stages : (one.stages ?? []) }
      : { ...one, other: same.other }
  })

  return [...merged, ...tasks.filter(task => !used.has(task) && task.startedAt >= until)]
}

/** 別的對話也一樣：要看的時候才補階段，補好存回去。 */
async function withStages(
  $: EngineInterface,
  home: string,
  held: Conversation,
): Promise<Conversation> {
  if (held.tasks.every(task => task.stages !== undefined)) {
    return held
  }

  const projects = (await $.fs.exists(`${home}/projects`)) ? await $.fs.list(`${home}/projects`) : []

  for (const { name, kind } of projects) {
    const path = `${home}/projects/${name}/${held.id}.jsonl`

    if (kind === 'dir' && (await $.fs.exists(path))) {
      const found = await backfill($, path, Number.MAX_SAFE_INTEGER)
      const next = { ...held, tasks: withFoundStages(held.tasks, found.tasks) }
      await save($, home, next)

      return next
    }
  }

  return held
}

/** 點進去看的那一列：把它的對話讀出來，任務照時間排。 */
export async function loadViewed(
  $: EngineInterface,
  home: string,
  row: Pick<PastRow, 'ids' | 'title'>,
  now: number,
): Promise<Viewed> {
  const found = await Promise.all(
    row.ids.map(async id => {
      const held = await load($, fileOf(home, id))

      return held && (await withStages($, home, held).catch(() => held))
    }),
  )

  return {
    title: row.title,
    tasks: recentTasks(
      found.flatMap(held => held?.tasks ?? []),
      now,
    ).sort((a, b) => a.startedAt - b.startedAt),
  }
}

/** 同一個排程每跑一次就是一個對話，併成一列，才不會把真正在做的事洗掉。 */
const mergeScheduled = (rows: readonly PastRow[]): PastRow[] => {
  const merged = new Map<string, PastRow>()

  for (const row of rows) {
    const key = row.title.startsWith(SCHEDULED) ? row.title : (row.ids[0] ?? '')
    const held = merged.get(key)

    merged.set(
      key,
      held === undefined
        ? row
        : {
            ...held,
            ids: [...held.ids, ...row.ids],
            at: Math.max(held.at, row.at),
            count: held.count + row.count,
            usd: held.usd + row.usd,
            share: held.share + row.share,
          },
    )
  }

  return [...merged.values()]
}

/** 從 from 那天到 to 那天，每天各用多少。 */
const daysOf = (paid: readonly Paid[], from: number, to: number): Day[] => {
  const first = startOfDay(from)

  return Array.from({ length: Math.round((startOfDay(to) - first) / DAY) + 1 }, (_, index) => {
    // 加半天再取零點，換日光節約時間的那天才不會算錯。
    const at = startOfDay(first + index * DAY + DAY / 2)
    const { usd, tokens, fresh } = add(paid.filter(one => startOfDay(one.at) === at))

    return { at, usd, tokens, fresh }
  })
}

type Range = Pick<ThisWeek, 'weeksAgo' | 'since' | 'until' | 'isSinceReset'> & { now: number }

/** 那一週每個對話各用了多少，用得多的在前。 */
const weekOf = (
  paid: readonly Paid[],
  found: readonly Conversation[],
  { weeksAgo, since, until, now, isSinceReset }: Range,
): ThisWeek => {
  const folders = new Map(found.map(held => [held.id, held]))
  const rows = new Map<string, WeekRow>()
  const recent = paid.filter(one => one.at >= since && one.at < until)
  // 還沒過完的一週，跟前一週同一個時候比才公平。
  const passed = Math.min(now, until) - since
  // 太久以前的沒有紀錄；才過幾個小時，比出來會忽大忽小。
  const isFair = since - 7 * DAY >= now - 30 * DAY && passed >= DAY
  const before = paid.filter(one => one.at >= since - 7 * DAY && one.at < since - 7 * DAY + passed)

  for (const one of recent) {
    const held = folders.get(one.conversation)
    const title = held?.tasks[0]?.title ?? one.title
    const key = title.startsWith(SCHEDULED) ? title : one.conversation
    const row = rows.get(key)

    rows.set(key, {
      ...add([one, ...(row === undefined ? [] : [row])]),
      ids: [...new Set([...(row?.ids ?? []), one.conversation])],
      title,
      folder: held?.folder ?? '',
      at: Math.max(one.at, row?.at ?? 0),
      count: (row?.count ?? 0) + 1,
    })
  }

  const helpers = recent.map(one => one.helpers)
  const sizes = recent.map(one => one.tokens).sort((a, b) => a - b)

  return {
    weeksAgo,
    since,
    until,
    isSinceReset,
    days: daysOf(recent, since, Math.min(now, until - 1)),
    ...(isFair && { before: add(before).tokens }),
    total: add(recent),
    rows: [...rows.values()].sort((a, b) => b.tokens - a.tokens),
    typical: sizes[Math.floor(sizes.length / 2)] ?? 0,
    helpers: {
      tokens: helpers.reduce((n, one) => n + one.tokens, 0),
      share: helpers.reduce((n, one) => n + one.share, 0),
      usd: helpers.reduce((n, one) => n + one.usd, 0),
    },
    saving: recent.reduce((n, one) => n + one.saving, 0),
  }
}

/** 把第一句話換成側邊欄上的名稱。排程照排程的名字併成一列，不換。 */
async function withTitles($: EngineInterface, home: string, past: Past): Promise<Past> {
  const isNamed = (row: { title: string; ids: string[] }) =>
    row.ids.length === 1 && !row.title.startsWith(SCHEDULED)
  const ids = [...past.thisWeek.rows, ...past.rows].filter(isNamed).flatMap(row => row.ids)
  const titles = await titlesOf($, home, new Set(ids))
  const rename = <Row extends { title: string; ids: string[] }>(row: Row): Row => ({
    ...row,
    title: (isNamed(row) && titles.get(row.ids[0] ?? '')) || row.title,
  })

  return {
    ...past,
    thisWeek: { ...past.thisWeek, rows: past.thisWeek.rows.map(rename) },
    rows: past.rows.map(rename),
  }
}

/** @param resetAt 本週額度什麼時候重置；不知道就看最近 7 天。 */
export async function loadPast(
  $: EngineInterface,
  home: string,
  now: number,
  look: Look,
  resetAt?: number,
): Promise<Past> {
  const folder = `${home}/tappy-tokens`
  const entries = home !== '' && (await $.fs.exists(folder)) ? await $.fs.list(folder) : []
  const recent = entries.filter(
    entry => entry.name.endsWith('.json') && entry.mtimeMs > now - 30 * DAY,
  )
  const found: Conversation[] = []

  for (let at = 0; at < recent.length; at += 25) {
    const batch = recent.slice(at, at + 25).map(entry =>
      loadKnown($, `${folder}/${entry.name}`, entry.mtimeMs),
    )


    for (const held of await Promise.all(batch)) {
      if (held !== undefined) {
        found.push({ ...held, tasks: recentTasks(held.tasks, now) })
      }
    }
  }

  const paid = withoutCopies(
    found.flatMap(held =>
      held.tasks.map(task => ({
        conversation: held.id,
        title: task.title,
        at: task.startedAt,
        ...totalOf(task, look),
        ...helpersOf(task, look),
      })),
    ),
  )
  const since = (start: number) => add(paid.filter(one => one.at >= start))
  const today = startOfDay(now)
  const isSinceReset = resetAt !== undefined && resetAt > now && resetAt - 7 * DAY < now
  const { weeksAgo } = look
  const until = (isSinceReset ? resetAt : now + 1) - weeksAgo * 7 * DAY

  const result: Past = {
    thisWeek: weekOf(paid, found, { weeksAgo, since: until - 7 * DAY, until, now, isSinceReset }),
    days: daysOf(paid, today - 13 * DAY + DAY / 2, now),
    // 額度每週重置一次，要跟方案比就得拿完整的一週；最近 7 天會橫跨兩週，數字會虛高。
    ...(isSinceReset && {
      lastWeek: add(paid.filter(one => one.at >= resetAt - 14 * DAY && one.at < resetAt - 7 * DAY)),
    }),
    today: since(today),
    week: since(now - 7 * DAY),
    month: since(now - 30 * DAY),
    rows: mergeScheduled(
      found
      .filter(held => held.tasks.length > 0)
      .map(held => ({
        ids: [held.id],
        title: held.tasks[0]?.title ?? '',
        folder: held.folder,
        at: held.tasks.at(-1)?.startedAt ?? 0,
        count: held.tasks.length,
        ...add(held.tasks.map(task => totalOf(task, look))),
      })),
    )
      .sort((a, b) => (look.sort === 'cost' ? b.usd - a.usd : b.at - a.at))
      .slice(0, 30),
  }

  // 名稱只是讓人好認，讀不到也不能讓用量出不來。
  return withTitles($, home, result).catch(() => result)
}
