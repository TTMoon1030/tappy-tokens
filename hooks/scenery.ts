import { coffee } from './film/coffee'
import { count } from './format'
import { say } from './lang'
import { moving, open, photo } from './stage'

/**
 * 簡單版首頁的小圖：額度錶、大冰美、每天的長條、階段的圓點。最上面的大畫面在 stage.ts。
 * 大冰美的 3D 是先算好的（art/），動作用 CSS 播；使用者要求減少動態時停在完成的樣子。
 */

/** 主角身上的珊瑚色，也是面板的主色：重點數字、今天、正在做的都用它。 */
const CORAL = '#ff7a50'
const GOOD = '#2fb573'
const WARM = '#c98a12'
const HOT = '#dc3545'
const GRAY = '#8e8e93'

// ---- 額度錶 ----

const polar = (r: number, turn: number): string => {
  const angle = Math.PI * (1 - turn)

  return `${(130 + r * Math.cos(angle)).toFixed(1)} ${(122 - r * Math.sin(angle)).toFixed(1)}`
}

/** 半圈的長度，拿來算亮到哪裡。 */
const HALF = Math.PI * 92

/** 本週額度還剩多少：一道弧線，剩多少亮多少。left 是 0 到 1。 */
export const fuelGauge = (left: number, isEntering: boolean): string => {
  const at = Math.min(1, Math.max(0, left))
  const isLow = at < 0.2
  const tone = isLow ? HOT : CORAL
  const bow = `M${polar(92, 0)}A92 92 0 0 1 ${polar(92, 1)}`
  const lit = Math.max(0.1, at * HALF).toFixed(1)
  const moves = `${isEntering ? '.n{animation:n 1.2s cubic-bezier(.2,.8,.2,1) backwards}' : ''}${isLow ? '.w{animation:w 1.2s ease-in-out infinite}' : ''}`

  return [
    open(260, 150),
    `<style>${moving(moves)}@keyframes n{from{stroke-dasharray:.1 ${HALF.toFixed(1)}}}@keyframes w{50%{opacity:.25}}</style>`,
    `<g fill="none" stroke-width="14" stroke-linecap="round"><path d="${bow}" stroke="${GRAY}" stroke-opacity=".22"/><path class="n" d="${bow}" stroke="${tone}" stroke-dasharray="${lit} ${HALF.toFixed(1)}"/></g>`,
    `<g font-family="system-ui,sans-serif" font-weight="600" font-size="16" fill="${GRAY}" text-anchor="middle"><text x="38" y="147">E</text><text x="222" y="147">F</text></g>`,
    `<path class="${isLow ? 'w' : ''}" transform="translate(112 74) scale(1.9)" d="M11 0L1 13h7l-2 11L18 9h-8z" fill="${isLow ? HOT : GRAY}"/>`,
    '</svg>',
  ].join('')
}

// ---- 大冰美 ----

const CUP = { width: 101, height: 140, last: 10 }

/** 一杯多少錢；只拿來打比方。 */
export const CUP_PRICE = 50

/** 英文版的一杯冰咖啡，美元。 */
export const CUP_DOLLARS = 4

/** 最多畫這麼多杯，再多就只用文字說。 */
const MOST_CUPS = 5

/** 花的錢等於幾杯大冰美：一杯一杯倒滿，最後一杯倒到剩下的比例。 */
export const coffeeCups = (cups: number, isEntering: boolean): string => {
  const shown = Math.max(1, Math.min(MOST_CUPS, Math.ceil(cups)))
  const levels = Array.from({ length: shown }, (_, i) => {
    const part = Math.min(1, Math.max(0, cups - i))

    return part > 0 ? Math.max(1, Math.round(part * CUP.last)) : 0
  })
  const x = (level: number) => `translateX(${-level * CUP.width}px)`
  const rules = levels.map((level, i) => `.u${i}{transform:${x(level)}}`).join('')
  const pours = levels
    .map((level, i) =>
      level > 0 ? `.u${i}{animation:u${i} ${level * 55}ms steps(${level}) ${i * 420}ms backwards}` : '',
    )
    .join('')
  const width = shown * 74

  return [
    open(width, 104),
    `<style>${rules}${isEntering ? moving(pours) : ''}${isEntering ? levels.map((_, i) => `@keyframes u${i}{from{transform:${x(0)}}}`).join('') : ''}</style>`,
    `<defs><image id="i" width="${CUP.width * (CUP.last + 1)}" height="${CUP.height}" ${photo(coffee)}/></defs>`,
    levels
      .map(
        (_, i) =>
          `<svg x="${i * 74}" width="75" height="104" viewBox="0 0 ${CUP.width} ${CUP.height}"><g class="u${i}"><use href="#i"/></g></svg>`,
      )
      .join(''),
    '</svg>',
  ].join('')
}

// ---- 每天的長條 ----

const dayName = (day: number): string => say('日一二三四五六'.charAt(day), ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day] ?? '')

/** 長條上面的短數字：1,234 萬、1.2 億。 */
const inTenThousands = (n: number): string =>
  n >= 99_995_000
    ? `${(n / 100_000_000).toFixed(1)} 億`
    : n >= 10_000
      ? `${Math.round(n / 10_000).toLocaleString('en-US')} 萬`
      : '1 萬內'

/** 每天一根，今天用珊瑚色；上面寫幾萬 token，底下寫星期。 */
export const dayBars = (
  days: readonly { at: number; tokens: number }[],
  isEntering: boolean,
  hasToday = true,
): string => {
  const most = Math.max(...days.map(day => day.tokens), Number.MIN_VALUE)
  const slot = 600 / days.length
  const width = slot * 0.6

  return [
    open(600, 196),
    `<style>.g{transform-box:fill-box;transform-origin:bottom}${isEntering ? moving('.g{animation:g .7s cubic-bezier(.3,1.4,.5,1) backwards}') : ''}@keyframes g{from{transform:scaleY(0)}}</style>`,
    `<defs><linearGradient id="y" x2="0" y2="1"><stop stop-color="#ffb097"/><stop offset="1" stop-color="#ff7a50"/></linearGradient></defs>`,
    ...days.map(({ at, tokens }, i) => {
      // 以前的週沒有今天，改成標出用最多的那天。
      const isToday = hasToday ? i === days.length - 1 : tokens === most
      const day = new Date(at)
      const tall = tokens > 0 ? Math.max(12, (tokens / most) * 138) : 6
      const x = i * slot + (slot - width) / 2

      const name = !hasToday
        ? `${day.getMonth() + 1}/${day.getDate()}`
        : isToday
          ? say('今天', 'Today')
          : dayName(day.getDay())
      const shown = tokens > 0 ? say(inTenThousands, count)(tokens) : ''

      return `<text x="${(x + width / 2).toFixed(1)}" y="${(132 - tall + 22).toFixed(1)}" font-family="system-ui,sans-serif" font-size="16" text-anchor="middle" fill="${GRAY}">${shown}</text><rect class="g" style="animation-delay:${i * 35}ms" x="${x.toFixed(1)}" y="${(162 - tall).toFixed(1)}" width="${width.toFixed(1)}" height="${tall.toFixed(1)}" rx="${Math.min(9, tall / 2)}" fill="${isToday ? 'url(#y)' : GRAY}" fill-opacity="${isToday ? 1 : tokens > 0 ? 0.42 : 0.2}"/><text x="${(x + width / 2).toFixed(1)}" y="189" font-family="'Microsoft JhengHei UI','PingFang TC',sans-serif" font-size="19" text-anchor="middle" fill="${isToday ? '#e8602f' : GRAY}" font-weight="${isToday ? 800 : 500}">${name}</text>`
    }),
    '</svg>',
  ].join('')
}

// ---- 一條比例 ----

export type Slice = { share: number; color: string }

/** 圓角長條；剛打開時從左邊長出來。 */
export const meterBar = (slices: readonly Slice[], height: number, isEntering: boolean): string => {
  let x = 0
  const parts = slices.map(({ share, color }) => {
    const from = x
    x += Math.max(0, share) * 600

    return `<rect x="${from.toFixed(1)}" width="${Math.max(0, share * 600).toFixed(1)}" height="${height}" fill="${color}"/>`
  })

  // 高度由外面固定，寬度跟著面板拉長。
  return `${open(600, height).replace('>', ' preserveAspectRatio="none">')}<style>${isEntering ? moving('.m{animation:m .8s cubic-bezier(.2,.8,.2,1) backwards}') : ''}@keyframes m{from{transform:scaleX(0)}}</style><clipPath id="c"><rect width="600" height="${height}" rx="${height / 2}"/></clipPath><g clip-path="url(#c)"><rect width="600" height="${height}" fill="${GRAY}" fill-opacity=".2"/><g class="m">${parts.join('')}</g></g></svg>`
}

// ---- 階段的圓點 ----

/** 階段的號碼；正在做的那一個會一圈一圈亮起來。 */
export const stageDot = (index: number, isCurrent: boolean): string =>
  `${open(48, 48)}<style>.p{transform-origin:24px 24px}${isCurrent ? moving('.p{animation:p 1.5s ease-out infinite}') : ''}@keyframes p{from{transform:scale(.7);opacity:.7}to{transform:scale(1.15);opacity:0}}</style>${isCurrent ? `<circle class="p" cx="24" cy="24" r="20" fill="${CORAL}"/>` : ''}<circle cx="24" cy="24" r="16" fill="${isCurrent ? CORAL : GRAY}" fill-opacity="${isCurrent ? 1 : 0.28}"/><text x="24" y="31" font-family="system-ui,sans-serif" font-size="19" font-weight="700" text-anchor="middle" fill="${isCurrent ? '#2a2430' : GRAY}">${index}</text></svg>`

export const COLORS = { CORAL, GOOD, WARM, HOT, GRAY } as const
