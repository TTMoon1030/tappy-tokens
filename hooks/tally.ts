import type { Conversation, Kind, Spend, Task } from '../types'
import { FAST, LONG_PROMPT, SONNET, WRITE_1H, WRITE_5M, priceOf } from './prices'

export const KINDS: readonly Kind[] = ['output', 'write', 'read', 'input']

/** 一次請求的用量，欄位名照 API。 */
export type Usage = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
  /** 寫入快取的 token 裡，保留 1 小時的部分；其餘算 5 分鐘。 */
  ephemeral_1h_input_tokens?: number
}

/** 一次請求的 token 乘上單價。單價表沒有的模型只算 token，成本是 0。 */
export const spendOf = (model: string, usage: Usage, isFast = false): Spend => {
  const written = usage.cache_creation_input_tokens
  const hour = Math.min(written, usage.ephemeral_1h_input_tokens ?? 0)
  const prompt = usage.input_tokens + usage.cache_read_input_tokens + written
  const price = priceOf(model)
  const rate = prompt > LONG_PROMPT && price?.long ? price.long : price
  const per = (isFast ? FAST : 1) / 1_000_000
  const input = (rate?.input ?? 0) * per

  return {
    output: { tokens: usage.output_tokens, usd: usage.output_tokens * (rate?.output ?? 0) * per },
    write: { tokens: written, usd: (hour * WRITE_1H + (written - hour) * WRITE_5M) * input },
    read: {
      tokens: usage.cache_read_input_tokens,
      usd: usage.cache_read_input_tokens * (rate?.read ?? 0) * per,
    },
    input: { tokens: usage.input_tokens, usd: usage.input_tokens * input },
  }
}

/** 同樣的份量用 Sonnet 做要多少美元；本來就更便宜或查不到價錢的照原價。 */
export const asSonnet = (model: string, spend: Spend): number => {
  const from = priceOf(model)
  const to = priceOf(SONNET)

  if (from === undefined || to === undefined || from.input <= to.input) {
    return usdOf(spend)
  }

  return (
    (spend.output.usd * to.output) / from.output +
    (spend.read.usd * to.read) / from.read +
    ((spend.write.usd + spend.input.usd) * to.input) / from.input
  )
}

export const sum = (spends: readonly Spend[]): Spend => {
  const add = (kind: Kind) => ({
    tokens: spends.reduce((n, spend) => n + spend[kind].tokens, 0),
    usd: spends.reduce((n, spend) => n + spend[kind].usd, 0),
  })

  return { output: add('output'), write: add('write'), read: add('read'), input: add('input') }
}

export const usdOf = (spend: Spend): number => KINDS.reduce((n, kind) => n + spend[kind].usd, 0)

export const tokensOf = (spend: Spend): number =>
  KINDS.reduce((n, kind) => n + spend[kind].tokens, 0)

/** 新產生的 token：寫出來的，加上第一次讀進去的。其餘是重讀前文。 */
export const freshOf = (spend: Spend): number =>
  spend.output.tokens + spend.write.tokens + spend.input.tokens

export const spendOfTask = (task: Task): Spend =>
  sum([...Object.values(task.main), ...Object.values(task.agents)])

export const costOf = (task: Task): number => usdOf(spendOfTask(task)) + task.other

export const newTask = (id: string, title: string, startedAt: number): Task => ({
  id,
  title,
  startedAt,
  ms: 0,
  runningSince: null,
  main: {},
  agents: {},
  other: 0,
})

/** 把一次請求記到任務上。 */
export const withStep = (
  task: Task,
  loop: 'main' | 'agents',
  model: string,
  spend: Spend,
): Task => {
  const held = task[loop][model]

  return {
    ...task,
    [loop]: { ...task[loop], [model]: held === undefined ? spend : sum([held, spend]) },
  }
}

/** 改對話裡的某一個任務；找不到指定的就改最後一個。 */
export const changeTask = (
  held: Conversation,
  id: string | undefined,
  change: (task: Task) => Task,
): Conversation => {
  const found = held.tasks.findIndex(task => task.id === id)
  const at = found < 0 ? held.tasks.length - 1 : found

  return { ...held, tasks: held.tasks.map((task, index) => (index === at ? change(task) : task)) }
}
