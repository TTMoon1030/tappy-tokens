import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Conversation, Spend, Task } from '../types'
import {
  backfill,
  folderName,
  homeOf,
  loadSaved,
  save,
  withFoundStages,
  withFoundTasks,
} from './history'
import { stageOf, withStage } from './stages'
import type { ToolCall } from './stages'
import { changeTask, newTask, spendOf, sum, usdOf, withStep } from './tally'
import type { Usage } from './tally'
import { UNTYPED, titleOf } from './transcript'

/** 目前這個對話的任務。欄位有變就要換 shape 的標籤，舊格式的值才會被當作沒有。 */
const now = atom(
  { plugin: 'tappy-tokens', key: 'now' } as const,
  { id: '', folder: '', tasks: [], note: '' },
  { shape: 'now-1' },
)

// 以下是這次載入期間的變數，重新載入就歸零。

/** Claude Code 的設定資料夾；用量存在它底下的 tappy-tokens/。 */
let home = ''

/** 子代理編號 → 它這次在替哪一個任務、哪一個階段工作。 */
const jobOfAgent = new Map<string, { taskId: string; stage: string; isPlanned: boolean }>()

/**
 * Claude Code 自己也有一本帳，含搜尋費、壓縮對話、快速模式加價，這些逐步記不到。
 * counted 是逐步記到的美元，gap 是兩邊的差額；差額變大的部分就記成任務的「其他」。
 */
let counted = 0
let gap = 0
let ledger = 0

let isDirty = false
let hasFailedToSave = false
let writing: Promise<void> = Promise.resolve()

export const homeFolder = (): string => home

const addSpends = (a: Record<string, Spend>, b: Record<string, Spend>): Record<string, Spend> =>
  Object.fromEntries(
    [...new Set([...Object.keys(a), ...Object.keys(b)])].map(model => [
      model,
      sum([a[model], b[model]].filter(spend => spend !== undefined)),
    ]),
  )

/**
 * 補算還沒好時就自動接續的一輪，會先記成 UNTYPED；前面有任務了就併回去。
 */
const joinUntyped = (tasks: readonly Task[]): Task[] =>
  tasks.reduce<Task[]>((kept, task) => {
    const last = kept.at(-1)

    if (last === undefined || task.title !== UNTYPED) {
      return [...kept, task]
    }

    return [
      ...kept.slice(0, -1),
      {
        ...last,
        ms: last.ms + task.ms,
        runningSince: task.runningSince,
        main: addSpends(last.main, task.main),
        agents: addSpends(last.agents, task.agents),
        other: last.other + task.other,
        ...(last.stages && { stages: [...last.stages, ...(task.stages ?? [])] }),
      },
    ]
  }, [])

/** 放著讓它自己跑完。對話關掉時，還在等的呼叫會被中止，那不是錯誤。 */
export const inBackground = (work: Promise<unknown>): void => {
  work.catch(() => undefined)
}

/** 目前這個對話。在畫面裡讀，之後有變動就會自動重畫。 */
export async function readConversation($: EngineInterface): Promise<Conversation> {
  return read($, now)
}

/** 有變動才存檔；一次只寫一份，不會互相蓋到。 */
export async function flush($: EngineInterface): Promise<void> {
  if (isDirty && home !== '') {
    isDirty = false
    writing = writing.then(() => write($))
  }

  await writing
}

async function write($: EngineInterface): Promise<void> {
  try {
    const held = await read($, now)

    if (held.tasks.length > 0) {
      await save($, home, held)
    }
  } catch (error) {
    isDirty = true

    if (!hasFailedToSave) {
      hasFailedToSave = true
      $.ui.log(`任務用量存不進硬碟，「所有對話」會少這一個：${String(error)}`)
    }
  }
}

/** 換到目前這個對話：有存檔就讀存檔，沒有就從對話紀錄補算。 */
export async function openConversation($: EngineInterface): Promise<void> {
  const id = await $.session.id()
  const { transcriptPath } = await $.session.info()
  home = homeOf(transcriptPath)
  ledger = (await $.session.usage()).cost?.usd ?? 0
  gap = ledger - counted

  if ((await read($, now)).id === id) {
    await update($, now, held => ({ ...held, tasks: joinUntyped(held.tasks) }))
    inBackground(complete($, id, transcriptPath))

    return
  }

  const folder = folderName(await $.session.cwd())
  const held = home === '' ? undefined : await loadSaved($, home, id)
  // 補算進來的可能停在舊進度，真的打開時重新補算。
  const saved = held?.isImported ? undefined : held
  await update($, now, () => saved ?? { id, folder, tasks: [], note: '' })

  if (saved === undefined && transcriptPath !== '') {
    inBackground(recover($, id, transcriptPath))
  } else {
    inBackground(complete($, id, transcriptPath))
  }
}

/** 之前沒補算完的（note 有寫），整個重讀一次補齊；沒缺的話只補階段。 */
async function complete($: EngineInterface, id: string, transcriptPath: string): Promise<void> {
  const { note, tasks } = await read($, now)

  if (note === '' || transcriptPath === '') {
    return findStages($, id, transcriptPath)
  }

  const last = tasks.at(-1)
  // 正在跑的那一次由面板即時記，只補它之前的。
  const until = last?.runningSince != null ? last.startedAt : await $.clock.now()
  const found = await backfill($, transcriptPath, until)

  if (found.tasks.length > 0) {
    await update($, now, held =>
      held.id === id
        ? { ...held, tasks: joinUntyped(withFoundTasks(held.tasks, found.tasks, until)), note: '' }
        : held,
    )
    isDirty = true
    await flush($)
  }
}

/** 舊版記的任務沒有分階段，從對話紀錄補上。 */
async function findStages($: EngineInterface, id: string, transcriptPath: string): Promise<void> {
  const isMissing = (await read($, now)).tasks.some(task => task.stages === undefined)

  if (!isMissing || transcriptPath === '') {
    return
  }

  const found = await backfill($, transcriptPath, await $.clock.now())
  await update($, now, held =>
    held.id === id ? { ...held, tasks: withFoundStages(held.tasks, found.tasks) } : held,
  )
  isDirty = true
  await flush($)
}

async function recover($: EngineInterface, id: string, transcriptPath: string): Promise<void> {
  const before = await $.clock.now()
  // 剛結束的那一步可能還沒寫進檔案，等它一下。
  await $.clock.sleep(1500)
  const found = await backfill($, transcriptPath, before).catch(() => ({
    tasks: [],
    note: '讀不到對話紀錄，面板裝上之前的任務沒有補算。',
  }))

  await update($, now, held =>
    held.id === id
      ? { ...held, tasks: joinUntyped([...found.tasks, ...held.tasks]), note: found.note }
      : held,
  )
  isDirty = true
  await flush($)
}

/** 把帳上多出來、逐步沒記到的錢，算給最後一個任務。 */
async function settle($: EngineInterface): Promise<void> {
  const total = (await $.session.usage()).cost?.usd

  if (total === undefined) {
    return
  }

  if (total < ledger) {
    // 帳被歸零（/clear、接續別的對話），重新對齊。
    gap = total - counted
  }

  ledger = total
  const extra = total - counted - gap

  if (extra > 0.00005) {
    gap += extra
    await update($, now, held =>
      changeTask(held, undefined, task => ({ ...task, other: task.other + extra })),
    )
  }
}

export async function startTask(
  $: EngineInterface,
  turnId: string,
  text: string,
): Promise<void> {
  if ((await $.session.id()) !== (await read($, now)).id) {
    await openConversation($)
  }

  await settle($)
  const title = titleOf(text)
  const at = await $.clock.now()

  await update($, now, held => {
    const isNew = title !== undefined || held.tasks.length === 0
    const tasks = isNew ? [...held.tasks, newTask(turnId, title ?? UNTYPED, at)] : held.tasks

    return changeTask({ ...held, tasks }, undefined, task => ({ ...task, runningSince: at }))
  })
}

/** 子代理開工：記住它在替哪一次任務工作，就算它跑到下一次任務開始之後才結束。 */
export async function startAgent($: EngineInterface, agentId: string): Promise<void> {
  const owner = (await read($, now)).tasks.at(-1)
  const stage = owner?.stages?.at(-1)

  if (owner !== undefined) {
    jobOfAgent.set(agentId, {
      taskId: owner.id,
      stage: stage?.name ?? '小幫手',
      isPlanned: stage?.isPlanned ?? false,
    })
  }
}

/** 記一步。回傳這件事記之前和之後的樣子，拿來看有沒有跨過提醒的門檻。 */
export async function countStep(
  $: EngineInterface,
  agentId: string | undefined,
  usage: Usage & { model: string },
  tools: readonly ToolCall[],
): Promise<{ before: Task; after: Task } | undefined> {
  const spend = spendOf(usage.model, usage)
  const loop = agentId === undefined ? 'main' : 'agents'
  const job = agentId === undefined ? undefined : jobOfAgent.get(agentId)
  const at = await $.clock.now()
  counted += usdOf(spend)
  let owner = ''
  let earlier: Task | undefined

  const next = await update($, now, before => {
    const held =
      before.tasks.length > 0 ? before : { ...before, tasks: [newTask(`at-${at}`, UNTYPED, at)] }

    earlier = held.tasks.find(task => task.id === job?.taskId) ?? held.tasks.at(-1)
    owner = earlier?.id ?? ''

    if (agentId !== undefined) {
      return changeTask(held, job?.taskId, task =>
        withStage(withStep(task, loop, usage.model, spend), job?.stage ?? '小幫手', spend, at, {
          isMain: false,
          isPlanned: job?.isPlanned ?? false,
        }),
      )
    }

    const taskId = held.tasks.at(-1)?.id ?? ''
    const { plan, stage } = stageOf(tools, held.plan, taskId)

    return changeTask({ ...held, ...(plan && { plan }) }, undefined, task =>
      withStage(withStep(task, loop, usage.model, spend), stage, spend, at, {
        isMain: true,
        isPlanned: plan?.taskId === taskId,
      }),
    )
  })
  isDirty = true
  const after = next.tasks.find(task => task.id === owner)

  return earlier === undefined || after === undefined ? undefined : { before: earlier, after }
}

export async function finishTask($: EngineInterface, ms: number): Promise<void> {
  await settle($)
  await update($, now, held =>
    changeTask(held, undefined, task => ({ ...task, ms: task.ms + ms, runningSince: null })),
  )
  isDirty = true
}
