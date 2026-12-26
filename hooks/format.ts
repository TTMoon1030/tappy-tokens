import type { Look } from '../types'
import { say } from './lang'

const short = (n: number): string =>
  n < 99.95 ? n.toFixed(1) : Math.round(n).toLocaleString('en-US')

/** 82000 → 82K；1320000 → 1.3M；1320000000 → 1.3B。 */
const inThousands = (n: number): string => {
  const [size, unit] = n < 999_500 ? [1_000, 'K'] : n < 999_500_000 ? [1_000_000, 'M'] : [1_000_000_000, 'B']

  return `${short(n / size).replace(/\.0$/, '')}${unit}`
}

/** 1234 → 1,234；82000 → 8.2 萬；132000000 → 1.3 億。 */
export const count = (n: number): string => {
  if (n < 9_999.5) {
    return Math.round(n).toLocaleString('en-US')
  }

  return say(inTenThousands, inThousands)(n)
}

const inTenThousands = (n: number): string =>
  n < 99_995_000 ? `${short(n / 10_000)} 萬` : `${short(n / 100_000_000)} 億`

const amount = (sign: string, n: number, decimals: number): string => {
  const least = 10 ** -decimals

  if (n === 0) {
    return `${sign}0`
  }

  return n < least / 2
    ? `<${sign}${least.toFixed(decimals)}`
    : `${sign}${n.toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}`
}

export const dollars = (usd: number): string => amount('US$', usd, usd < say(1, 0.1) ? 3 : 2)

export const taiwanDollars = (usd: number, rate: number): string => {
  const twd = usd * rate

  return amount('NT$', twd, twd < 10 ? 2 : twd < 100 ? 1 : 0)
}

/** 照使用者選的幣別顯示。 */
export const money = (usd: number, look: Look): string =>
  look.isTwd ? taiwanDollars(usd, look.rate) : dollars(usd)

/** 0.0039 → 0.39%；0.24 → 24%。 */
export const percent = (fraction: number): string => {
  const n = fraction * 100

  if (n > 0 && n < 0.005) {
    return '<0.01%'
  }

  return `${n.toFixed(n === 0 || n >= 10 ? 0 : n < 1 ? 2 : 1)}%`
}

export const duration = (ms: number): string => {
  const minutes = Math.round(ms / 60_000)

  if (ms < 60_000) {
    return say(`${Math.round(ms / 1000)} 秒`, `${Math.round(ms / 1000)} sec`)
  }

  const hours = Math.floor(minutes / 60)

  return minutes < 60
    ? say(`${minutes} 分`, `${minutes} min`)
    : say(`${hours} 小時 ${minutes % 60} 分`, `${hours} h ${minutes % 60} min`)
}

export const startOfDay = (at: number): number => new Date(at).setHours(0, 0, 0, 0)

const two = (n: number): string => String(n).padStart(2, '0')

/** 今天只寫幾點幾分，其他天加上日期。 */
export const clock = (at: number, now: number): string => {
  const day = new Date(at)
  const time = `${two(day.getHours())}:${two(day.getMinutes())}`

  return startOfDay(at) === startOfDay(now)
    ? time
    : `${day.getMonth() + 1}/${day.getDate()} ${time}`
}

/** 中文字佔兩格。標題太長就截斷，讓金額留在同一行。 */
export const fit = (text: string, cells: number): string => {
  let used = 0
  let kept = ''

  for (const letter of text) {
    used += (letter.codePointAt(0) ?? 0) > 0x2e7f ? 2 : 1

    if (used > cells) {
      return `${kept}…`
    }

    kept += letter
  }

  return text
}
