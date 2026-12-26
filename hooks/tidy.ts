import { atom, read, update } from 'claude-code'
import type { EngineInterface, SessionCompactResult } from 'claude-code'

import type { Look } from '../types'
import { count, percent } from './format'
import { say } from './lang'

/**
 * 對話太長時幫忙整理：Claude 把前面濃縮成摘要，之後每一步就不用重讀那麼多。
 * 2026-12 對帳：最大的幾個對話都長到 90 多萬才被動整理，主對話有兩成用量花在重讀 30 萬以上的部分。
 */
const tidying = atom({ plugin: 'tappy-tokens', key: 'tidying' } as const, false, { shape: 'tidying-1' })

/** 裝到這麼多就值得整理；每多這麼多再提醒一次。 */
export const ROOMY = 300_000

export const isLong = (tokens: number | undefined): boolean => (tokens ?? 0) >= ROOMY

/** 提醒到第幾級了；這次載入期間有效。 */
let told = 0

export async function readTidying($: EngineInterface): Promise<boolean> {
  return read($, tidying)
}

/** 重新載入時，上次整理到一半的狀態不會再動了。 */
export async function resetTidying($: EngineInterface): Promise<void> {
  await update($, tidying, () => false)
}

/** 做完一件事時看一下：對話又長了一級，就說一次。 */
export async function mentionLength($: EngineInterface, look: Look): Promise<void> {
  const tokens = (await $.session.usage()).context.tokens ?? 0
  const level = Math.floor(tokens / ROOMY)

  if (level > told && look.alarm !== 'off') {
    $.ui.toast(
      say(
        `這個對話裝了 ${count(tokens)} token，之後每一步都要重讀這麼多。換話題就開新對話；要接著做，打開踢踢按「整理這個對話」。`,
        `This chat holds ${count(tokens)} tokens, and every step re-reads all of it. New topic? Start a new chat. Carrying on? Open Tappy and press “Compact this chat”.`,
      ),
      { timeoutMs: 12_000 },
    )
  }

  // 整理過變短了，也要跟著降回來。
  told = level
}

/** 最近一次整理的結果。 */
let result: SessionCompactResult | undefined

/** 對話被整理了，不管是誰發動的。 */
export const noteCompacted = (done: SessionCompactResult): void => {
  result = done
}

/**
 * 按下「整理這個對話」。
 * 桌面版不能直接用 $.session.compact()（實測會被拒絕），所以跟人一樣執行 /compact，結果由 session.compact 事件得知。
 */
export async function tidy($: EngineInterface): Promise<void> {
  if (await read($, tidying)) {
    return
  }

  await update($, tidying, () => true)
  result = undefined

  try {
    await $.command.run({ command: 'compact' })
    $.ui.toast(outcome(result), { timeoutMs: 8_000 })
  } catch (error) {
    $.ui.toast(
      say(`整理不了，可以在對話裡輸入 /compact 再試：${String(error)}`, `Couldn’t compact. Try typing /compact in the chat: ${String(error)}`),
    )
  } finally {
    await update($, tidying, () => false)
  }
}

const outcome = (done: SessionCompactResult | undefined): string => {
  if (done === undefined) {
    return say('這次沒有整理，可以在對話裡輸入 /compact 再試。', 'Nothing was compacted. Try typing /compact in the chat.')
  }

  if (done.skip !== undefined) {
    return say(`這次沒有整理：${done.skip}`, `Nothing was compacted: ${done.skip}`)
  }

  const { tokensBefore: before, tokensAfter: after } = done

  return before !== undefined && after !== undefined && after < before
    ? say(
        `整理好了：${count(before)} → ${count(after)} token，之後每一步少重讀 ${percent(1 - after / before)}。`,
        `Compacted: ${count(before)} → ${count(after)} tokens. Each step now re-reads ${percent(1 - after / before)} less.`,
      )
    : say('整理好了，之後每一步會少讀很多。', 'Compacted. Each step now re-reads much less.')
}
