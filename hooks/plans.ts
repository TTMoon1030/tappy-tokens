import type { Learned, Look, PlanId, Spend, Task } from '../types'
import type { Week } from './pace'
import { costOf } from './tally'

/**
 * 訂閱方案的換算：這些用量佔一週總用量的幾成，就分攤幾成的週費。
 *
 * 月費是官方定價。一週總用量官方只公布倍數、不公布數字，這裡用第三方每週實測的中位數，
 * 單位是「照 API 定價值多少美元」。使用者可以在面板上改成自己的數字。
 */
export const PLAN_SOURCE = 'https://claude.com/pricing'
export const ALLOWANCE_SOURCE = 'https://wokey.ai/claude-usage-limits'
export const PLANS_CHECKED_ON = '2026-12-25'

export type Plan = { name: string; monthly: number; allowance: number }

export const PLANS: Readonly<Record<PlanId, Plan>> = {
  pro: { name: 'Pro', monthly: 20, allowance: 213 },
  max: { name: 'Max', monthly: 100, allowance: 785 },
  ultra: { name: 'Ultra', monthly: 200, allowance: 2045 },
}

export const PLAN_IDS: readonly PlanId[] = ['pro', 'max', 'ultra']

const WEEKS_PER_MONTH = 365.25 / 12 / 7

/**
 * 官方活動期間，用量只按比例計入額度。
 * 2026 假期活動：https://support.claude.com/en/articles/19096155-holiday-2026-usage-promotion
 */
const OFFERS = [
  { from: Date.UTC(2026, 11, 21, 19), to: Date.UTC(2027, 0, 4), counts: 0.5 },
] as const

/** 這個時間點的用量，有幾成計入額度。 */
export const countsAt = (at: number): number =>
  OFFERS.find(offer => at >= offer.from && at < offer.to)?.counts ?? 1

export const weeklyFee = (plan: PlanId): number => PLANS[plan].monthly / WEEKS_PER_MONTH

/**
 * 帳號實際用量證明預設值低估了幾倍；沒有低估就是 1。
 * 各方案之間的倍數不變，所以一起放大。
 */
export const correction = ({ learned }: Look): number =>
  learned == null ? 1 : Math.max(1, learned.allowance / PLANS[learned.plan].allowance)

export const allowanceOf = (look: Look, plan: PlanId = look.plan): number =>
  look.allowances[plan] ?? Math.round(PLANS[plan].allowance * correction(look))

/** 帳號用不到這麼多時，1% 的四捨五入誤差太大，先不校正。 */
const LEAST_PERCENT = 5

/**
 * 用帳號實際的百分比校正一週總用量：這台電腦記到的用量除以帳號用掉的比例，就是一週至少有多少。
 * 其他裝置也會用，所以只能證明「至少」；比預設小時不採用（見 correction）。
 * @param spent 重置到現在這台電腦記到的用量，照 API 定價值多少美元，已經算進活動折扣。
 * @returns 要記下來的新數字；跟上次差不多就沒有。
 */
export const learnFrom = (look: Look, week: Week, spent: number): Learned | undefined => {
  const { percentUsed: percent, resetsAt = '' } = week
  const held = look.learned

  // 用滿之後走的是加購額度，不算在週額度裡，拿來除會估得太大。
  if (percent < LEAST_PERCENT || percent >= 100 || spent <= 0) {
    return undefined
  }

  const allowance = Math.round(spent / ((percent + 0.5) / 100))
  const isSame = held != null && held.plan === look.plan && held.resetsAt === resetsAt && held.percent === percent

  return isSame && Math.abs(allowance / held.allowance - 1) < 0.02
    ? undefined
    : { plan: look.plan, allowance, percent, resetsAt }
}

/** 同樣的用量換到別的方案，佔那個方案一週額度的比例。share 是在目前方案的比例。 */
export const shareOn = (share: number, look: Look, plan: PlanId): number =>
  (share * allowanceOf(look)) / allowanceOf(look, plan)

const scaled = (loop: Record<string, Spend>, by: number): Record<string, Spend> => {
  const scale = ({ tokens, usd }: Spend['output']) => ({ tokens, usd: usd * by })

  return Object.fromEntries(
    Object.entries(loop).map(([model, spend]) => [
      model,
      {
        output: scale(spend.output),
        write: scale(spend.write),
        read: scale(spend.read),
        input: scale(spend.input),
      },
    ]),
  )
}

/** 一次任務佔一週額度的比例，1 是整週。task 要給照 API 定價的原始資料。 */
export const weekFraction = (task: Task, look: Look): number =>
  (costOf(task) * countsAt(task.startedAt)) / allowanceOf(look)

/** 照使用者選的算法換算任務的金額；token 數不變。 */
export const inBasis = (task: Task, look: Look): Task => {
  if (look.basis === 'api') {
    return task
  }

  const by = (countsAt(task.startedAt) * weeklyFee(look.plan)) / allowanceOf(look)

  return {
    ...task,
    main: scaled(task.main, by),
    agents: scaled(task.agents, by),
    other: task.other * by,
  }
}
