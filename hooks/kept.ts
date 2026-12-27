import type { Look, Place } from '../types'
import { PLACES } from './places'
import { PLANS } from './plans'

/**
 * 記在硬碟上的設定，所有對話共用。開著的對話可能是不同版本，所以讀和寫都要替別的版本想：
 * - 讀：不認得的值當作沒寫，不能讓整個面板畫不出來（1.5.0 讀到 1.6.0 的「料理」就整片空白）。
 * - 寫：不認得的欄位原樣留著；環境存在 scene，place 只放 1.5.0 也認得的。
 */
export type Choice = Partial<Omit<Look, 'tab' | 'open' | 'enteredAt' | 'weeksAgo'>>

type Stored = Readonly<Record<string, unknown>>

const oneOf = (...known: readonly unknown[]) => (value: unknown): boolean => known.includes(value)
const within = (low: number, high: number) => (value: unknown): boolean => typeof value === 'number' && value >= low && value <= high
const flag = (value: unknown): boolean => typeof value === 'boolean'
const thing = (value: unknown): boolean => typeof value === 'object' && value !== null && !Array.isArray(value)
const isPlan = (value: unknown): boolean => typeof value === 'string' && Object.hasOwn(PLANS, value)
const isPlace = (value: unknown): value is Place => typeof value === 'string' && Object.hasOwn(PLACES, value)

const FITS: Readonly<Record<Exclude<keyof Choice, 'place'>, (value: unknown) => boolean>> = {
  lang: oneOf('zh', 'en'),
  isTwd: flag,
  rate: within(0.01, 1000),
  basis: oneOf('api', 'plan'),
  plan: isPlan,
  hasPlan: flag,
  isPaygo: flag,
  allowances: thing,
  learned: value => thing(value) && isPlan((value as Stored)['plan']),
  sort: oneOf('recent', 'cost'),
  seat: oneOf('band', 'widget', 'off'),
  size: within(10, 1000),
  alarm: oneOf('2', '5', '10', 'off'),
  isExpert: flag,
}

/** 讀設定：只留這一版認得的。一次都沒存過就是 undefined。 */
export const known = (stored: unknown): Choice | undefined => {
  if (!thing(stored)) {
    return undefined
  }

  const all = stored as Stored
  const place = [all['scene'], all['place']].find(isPlace)

  return {
    ...Object.fromEntries(Object.entries(FITS).filter(([key, fits]) => fits(all[key])).map(([key]) => [key, all[key]])),
    ...(place !== undefined && { place }),
  }
}

/** 1.5.0 認得的環境；加新環境時不要改這裡。 */
const isOldPlace = oneOf('saucer', 'office')

/** 寫設定：蓋在原本的上面，別的版本多存的東西才不會不見。 */
export const packed = (stored: unknown, { place, ...rest }: Choice): Stored => ({
  ...(thing(stored) ? (stored as Stored) : {}),
  ...rest,
  ...(place !== undefined && { scene: place, place: isOldPlace(place) ? place : 'saucer' }),
})

/** 1.6.0 直接把新環境存進 place，還開著的 1.5.0 會因此空白；要不要替它改寫。 */
export const needsMending = (stored: unknown): boolean =>
  thing(stored) && (stored as Stored)['place'] !== undefined && !isOldPlace((stored as Stored)['place'])
