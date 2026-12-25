import type { Plan, Task } from '../types'
import { stageOf, withStage } from './stages'
import type { ToolCall } from './stages'
import { newTask, spendOf, spendOfTask, tokensOf, withStep } from './tally'
import type { Usage } from './tally'

/**
 * 從對話紀錄檔補算面板裝上之前的任務。
 * 紀錄檔不是公開格式，讀不懂的行一律跳過，不要讓它弄壞面板。
 */

/** 沒有人送訊息、由系統自己開始的任務。 */
export const UNTYPED = '（自動執行）'

/** 排程任務的標題開頭。 */
export const SCHEDULED = '排程：'

/**
 * 這段文字開啟的是哪一次任務。
 * 回傳 undefined 代表不是新任務：背景工作回報、系統自動接續，都算在前一次任務裡。
 */
export const titleOf = (text: string): string | undefined => {
  const typed = text
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
    .replace(/(Task|Background) \(from the session that started this one\):/g, '')
    .trim()

  if (typed === '' || typed.startsWith('<task-notification')) {
    return undefined
  }

  const scheduled = /^<scheduled-task name="([^"]+)"/.exec(typed)?.[1]

  if (scheduled !== undefined) {
    return `${SCHEDULED}${scheduled}`
  }

  const command = /<command-name>\s*(.*?)\s*<\/command-name>/.exec(typed)?.[1]

  if (command !== undefined) {
    const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(typed)?.[1] ?? ''

    return oneLine(`${command} ${args}`)
  }

  return oneLine(typed.replace(/<\/?[a-z_-]+(?: [^<>]*)?>/gi, ' ')) || UNTYPED
}

const oneLine = (text: string): string =>
  [...text.replace(/\s+/g, ' ').trim()].slice(0, 80).join('')

type Block = { type?: string; text?: string; id?: string; name?: string; input?: unknown }

type Row = {
  type?: string
  uuid?: string
  timestamp?: string
  cwd?: string
  turnOrigin?: string
  isMeta?: boolean
  isSidechain?: boolean
  isCompactSummary?: boolean
  message?: {
    id?: string
    model?: string
    content?: string | Block[]
    usage?: Partial<Usage> & {
      speed?: string
      cache_creation?: { ephemeral_1h_input_tokens?: number }
    }
  }
}

/** 會開啟新任務的來源；其餘（背景回報、系統接續）併進前一次任務。 */
const OPENING = new Set(['human', 'scheduled', 'sdk', 'peer'])

/** 兩步之間隔超過這麼久，當作人離開了，不算進任務花的時間。 */
const AWAY = 30 * 60_000

type Step = {
  taskId: string
  loop: 'main' | 'agents'
  model: string
  usage: Usage
  isFast: boolean
  at: number
  tools: ToolCall[]
}

type TimedRow = Row & { at: number }

const parse = (line: string): TimedRow | undefined => {
  const isStep = line.includes('"type":"assistant"') && line.includes('"usage"')
  const isPrompt = line.includes('"type":"user"') && !line.includes('"type":"tool_result"')

  if (!isStep && !isPrompt) {
    return undefined
  }

  try {
    const row = JSON.parse(line) as Row

    return { ...row, at: Date.parse(row.timestamp ?? '') }
  } catch {
    return undefined
  }
}

const textOf = (content: string | Block[] | undefined): string =>
  typeof content === 'string'
    ? content
    : (content ?? []).map(block => (block.type === 'text' ? (block.text ?? '') : '')).join(' ')

/** @param before 只補算這個時間點之前的；之後的由面板即時記。 */
export const createReader = (before: number) => {
  const tasks: Task[] = []
  // 同一則回應會拆成好幾行、每行都帶同一份用量，所以用回應編號記，才不會重複計費。
  const steps = new Map<string, Step>()
  // 舊版的紀錄沒有 turnOrigin；新版裡沒有這個欄位的列，是 /model 這類不會用到模型的指令。
  let hasOrigins = false
  const seenTools = new Set<string>()
  let cwd = ''
  let lastAt = 0

  const isOpening = (row: Row): boolean => {
    if (row.isCompactSummary === true || row.isSidechain === true) {
      return false
    }

    if (row.turnOrigin === undefined) {
      return !hasOrigins && row.isMeta !== true
    }

    // 別的對話派工開出來的對話，第一則不是人打的，但它就是第一個任務。
    return OPENING.has(row.turnOrigin) || tasks.length === 0
  }

  const openTask = (title: string, row: TimedRow) => {
    tasks.push(newTask(row.uuid ?? `at-${row.at}`, title, row.at))
    lastAt = row.at
  }

  const readStep = (row: TimedRow, task: Task | undefined, loop: Step['loop']) => {
    const { id, model, usage } = row.message ?? {}
    const output = usage?.output_tokens ?? 0

    if (task === undefined || id === undefined || model === undefined || usage === undefined) {
      return
    }

    const held = steps.get(id)
    // 同一則回應叫的工具，散在好幾行。
    const tools = held?.tools ?? []

    for (const block of Array.isArray(row.message?.content) ? row.message.content : []) {
      if (block.type === 'tool_use' && !seenTools.has(block.id ?? '')) {
        seenTools.add(block.id ?? '')
        tools.push({ name: block.name ?? '', input: block.input })
      }
    }

    if ((held?.usage.output_tokens ?? -1) >= output) {
      return
    }

    steps.set(id, {
      taskId: task.id,
      loop,
      model,
      tools,
      at: held?.at ?? row.at,
      isFast: usage.speed === 'fast',
      usage: {
        input_tokens: usage.input_tokens ?? 0,
        output_tokens: output,
        cache_read_input_tokens: usage.cache_read_input_tokens ?? 0,
        cache_creation_input_tokens: usage.cache_creation_input_tokens ?? 0,
        ephemeral_1h_input_tokens: usage.cache_creation?.ephemeral_1h_input_tokens ?? 0,
      },
    })
  }

  return {
    /** 主對話紀錄的一行。 */
    main: (line: string) => {
      const row = parse(line)

      if (row === undefined || !(row.at < before)) {
        return
      }

      cwd ||= row.cwd ?? ''

      if (row.type === 'user') {
        hasOrigins ||= row.turnOrigin !== undefined
        const title = isOpening(row) ? titleOf(textOf(row.message?.content)) : undefined

        if (title !== undefined) {
          openTask(title, row)
        } else if (row.turnOrigin !== undefined) {
          // 自動接續的一輪：中間等待的時間不算。
          lastAt = row.at
        }

        return
      }

      if (tasks.length === 0) {
        openTask(UNTYPED, row)
      }

      const task = tasks.at(-1)
      const gap = row.at - lastAt

      if (task !== undefined && gap > 0 && gap < AWAY) {
        task.ms += gap
      }

      lastAt = Math.max(lastAt, row.at)
      readStep(row, task, row.isSidechain === true ? 'agents' : 'main')
    },

    /**
     * 一個子代理的紀錄檔：回傳的函式一次吃一行。
     * 子代理每次開工，算在當時最新的那一次任務上，就算它跑到下一次任務開始之後才結束。
     */
    agent: () => {
      let task: Task | undefined

      return (line: string) => {
        const row = parse(line)

        if (row === undefined || !(row.at < before)) {
          return
        }

        if (row.type === 'user' || task === undefined) {
          task = tasks.findLast(one => one.startedAt <= row.at) ?? tasks[0]
        }

        if (row.type === 'assistant') {
          readStep(row, task, 'agents')
        }
      }
    },

    /** 對話是在哪個資料夾進行的。 */
    cwd: (): string => cwd,

    /** 沒有用到 token 的（送出就中斷）不列。 */
    tasks: (): Task[] => {
      const held = new Map(tasks.map(task => [task.id, task]))
      // 主對話照時間先走一遍，才知道子代理開工時是哪個階段。
      const turns = [...steps.values()].sort((a, b) => a.at - b.at)
      const stages: { taskId: string; at: number; name: string; isPlanned: boolean }[] = []
      let plan: Plan | undefined

      for (const { taskId, tools, at, loop } of turns) {
        if (loop === 'main') {
          const next = stageOf(tools, plan, taskId)
          plan = next.plan
          stages.push({ taskId, at, name: next.stage, isPlanned: plan?.taskId === taskId })
        }
      }

      for (const { taskId, loop, model, usage, isFast, at } of turns) {
        const task = held.get(taskId)
        const isMain = loop === 'main'
        const stage =
          stages.findLast(one => one.taskId === taskId && one.at <= at) ??
          stages.find(one => one.taskId === taskId)

        if (task !== undefined && model !== '<synthetic>') {
          const spend = spendOf(model, usage, isFast)
          const isPlanned = stage?.isPlanned ?? false
          held.set(
            taskId,
            withStage(withStep(task, loop, model, spend), stage?.name ?? '小幫手', spend, at, {
              isMain,
              isPlanned,
            }),
          )
        }
      }

      return [...held.values()].filter(task => tokensOf(spendOfTask(task)) > 0)
    },
  }
}
