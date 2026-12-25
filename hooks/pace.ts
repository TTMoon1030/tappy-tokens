/** 這週的訂閱額度用了百分之幾、什麼時候重置。 */
export type Week = { percentUsed: number; resetsAt?: string }

export type Pace = {
  /** 額度用掉的比例、這一週過了的比例，都是 0 到 1。 */
  used: number
  elapsed: number
  /** 用得比時間快多少：calm 沒有比較快，fast 稍快，risky 快了 10 個百分點以上。 */
  level: 'calm' | 'fast' | 'risky'
  /** 照目前速度，到重置時會用到的比例；週初還看不準，就沒有。 */
  projected?: number
  /** 照目前速度會提前用完的話，是什麼時候。 */
  runsOutAt?: number
}

const DAY = 86_400_000
const WEEK = 7 * DAY

/** 用不到這麼多時，1% 的四捨五入就會讓步調看起來忽快忽慢，不判斷。 */
const LEAST_USED = 0.05

export const paceOf = (week: Week, now: number): Pace | undefined => {
  const resets = Date.parse(week.resetsAt ?? '')

  if (Number.isNaN(resets) || now >= resets) {
    return undefined
  }

  const spent = Math.max(0, now - (resets - WEEK))
  const elapsed = Math.min(1, spent / WEEK)
  const used = week.percentUsed / 100
  // 用百分點比，免得小數誤差讓剛好 10 的判成不到 10。
  const ahead = used >= LEAST_USED ? week.percentUsed - elapsed * 100 : 0
  const pace: Pace = {
    used,
    elapsed,
    level: ahead >= 10 ? 'risky' : ahead > 0 ? 'fast' : 'calm',
  }

  if (spent < DAY) {
    return pace
  }

  const projected = used / elapsed

  return projected > 1 && used < 1
    ? { ...pace, projected, runsOutAt: now - spent + spent / used }
    : { ...pace, projected }
}
