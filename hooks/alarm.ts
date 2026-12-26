import type { EngineInterface } from 'claude-code'

import type { Look, Task } from '../types'
import { count, fit, money, percent } from './format'
import { say, storedTitle } from './lang'
import { inBasis, weekFraction } from './plans'
import { costOf, spendOfTask, sum, tokensOf } from './tally'

/** 角落的訊息停多久；要看得完，又不能一直擋著。 */
const LINGER = 12_000

/** 離開這麼久還沒回來，才發系統通知；人在畫面前就不用響兩次。 */
const AWAY = 60_000

/** 小幫手用到這個比例，才值得說。 */
const MOSTLY = 0.5

/** 走過第幾道門檻了，0 是還沒到。 */
const levelOf = (task: Task, look: Look): number =>
  // 用 API 付費的沒有週額度可以比。加一點點，免得剛好 5% 因為小數誤差變成 4.999…%。
  look.alarm === 'off' || look.isPaygo === true ? 0 : Math.floor((weekFraction(task, look) * 100) / Number(look.alarm) + 1e-9)

/** 這件事用得兇不兇：至少過了一道門檻。 */
export const isHeavy = (task: Task, look: Look): boolean => levelOf(task, look) > 0

/** 這一步剛好跨過門檻的話，要說什麼；沒跨過就不說。 */
export const alarmOf = (before: Task, after: Task, look: Look): string | undefined => {
  if (levelOf(after, look) <= levelOf(before, look)) {
    return undefined
  }

  const tokens = tokensOf(spendOfTask(after))
  const helpers = tokensOf(sum(Object.values(after.agents))) / Math.max(1, tokens)

  const title = fit(storedTitle(after.title), 30)
  const share = percent(weekFraction(after, look))
  const cost = money(costOf(inBasis(after, look)), look)

  return [
    say(`「${title}」已經用掉一週額度的 ${share}（${count(tokens)} token，${cost}）。`, `“${title}” has used ${share} of your weekly limit (${count(tokens)} tokens, ${cost}). `),
    helpers >= MOSTLY ? say(`其中 ${percent(helpers)} 是小幫手用的。`, `Subagents used ${percent(helpers)} of that. `) : '',
    say('方向不對的話，現在停最省。', 'If it’s going the wrong way, stopping now saves the most.'),
  ].join('')
}

export async function warn($: EngineInterface, text: string): Promise<void> {
  $.ui.toast(text, { timeoutMs: LINGER })
  // 同一個 key，新的會蓋掉舊的，不會疊一排。
  await $.ui.notify(text, {
    title: say('踢踢：這件事用得有點多', 'Tappy: this task is using a lot'),
    key: 'heavy',
    delayMs: AWAY,
    untilBack: true,
  })
}
