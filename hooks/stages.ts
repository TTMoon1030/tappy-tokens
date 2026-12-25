import type { Plan, Spend, Stage, Task } from '../types'
import { noteOf } from './mood'
import { sum } from './tally'

/**
 * 把一次任務切成幾個階段。
 * Claude 有列步驟清單時，照清單切；沒有列時，照它在做的事（讀資料、寫檔案…）分。
 */

export type ToolCall = { name: string; input: unknown }

/** 列出步驟之前做的事，併成一段。 */
const BEFORE = '開始前的了解'

/** 沒有用工具的那一步，就是在寫回答。 */
const ANSWER = '寫回答'

type Item = { content?: unknown; subject?: unknown; status?: unknown }

const nameOf = (item: Item): string => String(item.content ?? item.subject ?? '').trim()

const fromList = (items: readonly Item[], taskId: string): Plan | undefined => {
  const names = items.map(nameOf).filter(name => name !== '')
  const running = items.findIndex(item => item.status === 'in_progress')
  const waiting = items.findIndex(item => item.status === 'pending')

  return names.length === 0
    ? undefined
    : { items: names, at: running >= 0 ? running : waiting >= 0 ? waiting : names.length - 1, taskId }
}

/** 讀懂各種步驟清單工具；不是清單工具就回傳 undefined。 */
const readPlan = (
  { name, input }: ToolCall,
  held: Plan | undefined,
  taskId: string,
): Plan | undefined => {
  const given = (input ?? {}) as Record<string, unknown>
  const isMine = held?.taskId === taskId

  if (name.endsWith('update_plan')) {
    if (Array.isArray(given['items'])) {
      return fromList(given['items'] as Item[], taskId)
    }

    if (held === undefined) {
      return undefined
    }

    const last = held.items.length - 1
    const done = Array.isArray(given['done']) ? (given['done'] as unknown[]).map(Number) : []
    const next =
      typeof given['start'] === 'number'
        ? given['start'] - 1
        : given['advance'] === true
          ? held.at + 1
          : done.length > 0
            ? Math.max(...done)
            : held.at

    return { ...held, at: Math.min(last, Math.max(0, next)), taskId }
  }

  if (name === 'TodoWrite' && Array.isArray(given['todos'])) {
    return fromList(given['todos'] as Item[], taskId)
  }

  if (name === 'TaskCreate' && typeof given['subject'] === 'string') {
    return { items: [...(isMine ? held.items : []), given['subject']], at: isMine ? held.at : 0, taskId }
  }

  if (name === 'TaskUpdate' && isMine && given['status'] === 'in_progress') {
    const at = Number(given['taskId']) - 1

    return at >= 0 && at < held.items.length ? { ...held, at } : held
  }

  return undefined
}

/** 這一步屬於哪個階段；步驟清單有變的話，一起回傳新的清單。 */
export const stageOf = (
  tools: readonly ToolCall[],
  held: Plan | undefined,
  taskId: string,
): { plan: Plan | undefined; stage: string } => {
  const plan = tools.reduce<Plan | undefined>((last, tool) => readPlan(tool, last, taskId) ?? last, held)

  if (plan?.taskId === taskId) {
    return { plan, stage: plan.items[plan.at] ?? ANSWER }
  }

  return { plan, stage: tools.length === 0 ? ANSWER : noteOf(tools.map(tool => tool.name)) }
}

/** 把一步記到階段上。isMain 是主對話自己的一步，子代理的只加用量。 */
export const withStage = (
  task: Task,
  name: string,
  spend: Spend,
  at: number,
  { isMain, isPlanned }: { isMain: boolean; isPlanned: boolean },
): Task => {
  const held = task.stages ?? []
  // 第一次列出清單：之前零散的步驟併成一段。
  const isFirstPlan = isPlanned && held.length > 0 && !held.some(stage => stage.isPlanned)
  const before: Stage[] = isFirstPlan
    ? [
        {
          name: BEFORE,
          startedAt: held[0]?.startedAt ?? at,
          steps: held.reduce((n, stage) => n + stage.steps, 0),
          spend: sum(held.map(stage => stage.spend)),
          isPlanned: true,
        },
      ]
    : held
  const found = before.findIndex(stage => stage.name === name)
  const steps = isMain ? 1 : 0

  return {
    ...task,
    stages:
      found < 0
        ? [...before, { name, startedAt: at, steps, spend, isPlanned }]
        : before.map((stage, index) =>
            index === found
              ? { ...stage, steps: stage.steps + steps, spend: sum([stage.spend, spend]) }
              : stage,
          ),
  }
}
