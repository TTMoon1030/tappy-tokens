/**
 * 官方 API 單價，美元／每百萬 token。
 * 改價或出新模型時只要改這個檔案，並更新 CHECKED_ON。
 */
export const SOURCE = 'https://platform.claude.com/docs/en/about-claude/pricing'
export const CHECKED_ON = '2026-12-25'

export type Rate = { input: number; output: number; read: number }

export type Price = Rate & {
  name: string
  /** 單次輸入超過 LONG_PROMPT 時改用的價錢（目前只有 Haiku 5.5 有）。 */
  long?: Rate
}

/** 寫入快取的價錢是輸入價的倍數，看保留多久。 */
export const WRITE_5M = 1.25
export const WRITE_1H = 2

/** 快速模式的價錢是一般價的倍數。 */
export const FAST = 2

export const LONG_PROMPT = 100_000

const PRICES: Readonly<Record<string, Price>> = {
  'claude-fable-5-2': { name: 'Fable 5.2', input: 8, output: 40, read: 0.2 },
  'claude-mythos-5-2': { name: 'Mythos 5.2', input: 8, output: 40, read: 0.2 },
  'claude-fable-5-1': { name: 'Fable 5.1', input: 10, output: 50, read: 0.25 },
  'claude-mythos-5-1': { name: 'Mythos 5.1', input: 10, output: 50, read: 0.25 },
  'claude-fable-5': { name: 'Fable 5', input: 10, output: 50, read: 1 },
  'claude-mythos-5': { name: 'Mythos 5', input: 10, output: 50, read: 1 },
  'claude-opus-5-6': { name: 'Opus 5.6', input: 4, output: 20, read: 0.2 },
  'claude-opus-5-5': { name: 'Opus 5.5', input: 4, output: 20, read: 0.2 },
  'claude-opus-5': { name: 'Opus 5', input: 5, output: 25, read: 0.5 },
  'claude-opus-4-8': { name: 'Opus 4.8', input: 5, output: 25, read: 0.5 },
  'claude-opus-4-7': { name: 'Opus 4.7', input: 5, output: 25, read: 0.5 },
  'claude-opus-4-6': { name: 'Opus 4.6', input: 5, output: 25, read: 0.5 },
  'claude-opus-4-5': { name: 'Opus 4.5', input: 5, output: 25, read: 0.5 },
  'claude-sonnet-5-6': { name: 'Sonnet 5.6', input: 2, output: 10, read: 0.1 },
  'claude-sonnet-5-5': { name: 'Sonnet 5.5', input: 2, output: 10, read: 0.1 },
  'claude-sonnet-5': { name: 'Sonnet 5', input: 2, output: 10, read: 0.2 },
  'claude-sonnet-4-6': { name: 'Sonnet 4.6', input: 3, output: 15, read: 0.3 },
  'claude-sonnet-4-5': { name: 'Sonnet 4.5', input: 3, output: 15, read: 0.3 },
  'claude-haiku-5-5': {
    name: 'Haiku 5.5',
    input: 0.1,
    output: 0.5,
    read: 0.01,
    long: { input: 0.5, output: 2.5, read: 0.05 },
  },
  'claude-haiku-4-5': { name: 'Haiku 4.5', input: 1, output: 5, read: 0.1 },
}

/** 單價頁一定會列的模型：目前這一代。 */
export const CURRENT: readonly string[] = [
  'claude-fable-5-2',
  'claude-opus-5-6',
  'claude-sonnet-5-6',
  'claude-haiku-5-5',
]

/** 建議小幫手換成這個來省用量。 */
export const SONNET = 'claude-sonnet-5-6'

/** 模型代號可能帶日期或 [1m] 這類尾巴，查價前先去掉。 */
export const priceOf = (model: string): Price | undefined =>
  PRICES[model.replace(/\[[^\]]*\]$/, '').replace(/-\d{8}$/, '')]

export const nameOf = (model: string): string => priceOf(model)?.name ?? model
