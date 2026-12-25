import type { EngineInterface } from 'claude-code'

/**
 * 側邊欄上的對話名稱。
 * app 會把名稱寫進對話紀錄檔，而且隔一陣子就在檔尾再寫一次，所以只讀最後一小段就找得到，
 * 幾 GB 的紀錄也不用整份讀。找不到就沒有名稱，改用第一句話當標題。
 */
const TAIL = 128 * 1024

/** 同一個對話的名稱，這麼久才重看一次。 */
const RECHECK = 60_000

const known = new Map<string, { mtimeMs: number; title: string | undefined }>()

const lastOf = (text: string, type: string, field: string): string | undefined => {
  const at = text.lastIndexOf(`\n{"type":"${type}"`)

  if (at < 0) {
    return undefined
  }

  try {
    const end = text.indexOf('\n', at + 1)
    const title: unknown = JSON.parse(text.slice(at + 1, end < 0 ? undefined : end))[field]

    return typeof title === 'string' && title.trim() !== '' ? title.replace(/\s+/g, ' ').trim() : undefined
  } catch {
    // 剛好寫到一半，下次再看。
    return undefined
  }
}

/** 使用者自己取的名稱優先，再來是自動取的。 */
export const titleIn = (tail: string): string | undefined =>
  lastOf(`\n${tail}`, 'custom-title', 'customTitle') ?? lastOf(`\n${tail}`, 'ai-title', 'aiTitle')

async function readTitle(
  $: EngineInterface,
  { path, size, mtimeMs }: { path: string; size: number; mtimeMs: number },
): Promise<string | undefined> {
  const held = known.get(path)

  if (held?.mtimeMs === mtimeMs) {
    return held.title
  }

  const tail = await $.fs
    .read(path, { offset: Math.max(0, size - TAIL), length: TAIL })
    .catch(() => '')
  // 這次沒讀到就沿用上次的，名稱才不會閃來閃去。
  const title = titleIn(tail) ?? held?.title
  known.set(path, { mtimeMs, title })

  return title
}

/** 這些對話在側邊欄叫什麼；沒有名稱的不在裡面。 */
export async function titlesOf(
  $: EngineInterface,
  home: string,
  ids: ReadonlySet<string>,
): Promise<Map<string, string>> {
  const titles = new Map<string, string>()

  if (ids.size === 0 || !(await $.fs.exists(`${home}/projects`))) {
    return titles
  }

  const folders = (await $.fs.list(`${home}/projects`)).filter(entry => entry.kind === 'dir')
  const logs = await Promise.all(
    folders.map(async ({ name }) =>
      (await $.fs.list(`${home}/projects/${name}`)).flatMap(entry => {
        const id = entry.name.replace(/\.jsonl$/, '')

        return id !== entry.name && ids.has(id)
          ? [{ id, path: `${home}/projects/${name}/${entry.name}`, size: entry.size, mtimeMs: entry.mtimeMs }]
          : []
      }),
    ),
  )

  await Promise.all(
    logs.flat().map(async log => {
      const title = await readTitle($, log)

      if (title !== undefined) {
        titles.set(log.id, title)
      }
    }),
  )

  return titles
}

let own: { id: string; at: number; title: string | undefined } | undefined

/** 這個對話自己的名稱，每分鐘最多重看一次。 */
export async function ownTitle(
  $: EngineInterface,
  home: string,
  id: string,
  now: number,
): Promise<string | undefined> {
  if (own?.id !== id || now - own.at >= RECHECK) {
    const found = await titlesOf($, home, new Set([id])).catch(() => new Map<string, string>())
    own = { id, at: now, title: found.get(id) ?? (own?.id === id ? own.title : undefined) }
  }

  return own.title
}
