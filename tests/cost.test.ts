import { describe, expect, test } from 'claude-code/testing'

import { clock, count, dollars, duration, fit, percent, taiwanDollars } from '../hooks/format'
import { paceOf } from '../hooks/pace'
import { allowanceOf, correction, countsAt, learnFrom, shareOn, weeklyFee } from '../hooks/plans'
import { nameOf, priceOf } from '../hooks/prices'
import { spendOf, tokensOf, usdOf } from '../hooks/tally'
import { titleIn } from '../hooks/titles'
import { createReader, titleOf } from '../hooks/transcript'
import type { Look } from '../types'

const MILLION = 1_000_000

const usage = (part: object) => ({
  input_tokens: 0,
  output_tokens: 0,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
  ...part,
})

/** 浮點數加總會有極小的誤差，比到小數第九位。 */
const near = (received: number, expected: number) =>
  expect(Math.abs(received - expected)).toBeLessThan(1e-9)

describe('照官方單價換算', () => {
  test('四種 token 各乘各的單價', () => {
    const spend = spendOf(
      'claude-opus-5-6',
      usage({
        input_tokens: MILLION,
        output_tokens: MILLION,
        cache_read_input_tokens: MILLION,
        cache_creation_input_tokens: 2 * MILLION,
        ephemeral_1h_input_tokens: MILLION,
      }),
    )

    near(spend.input.usd, 4)
    near(spend.output.usd, 20)
    near(spend.read.usd, 0.2)
    // 一百萬放 1 小時（US$8）加一百萬放 5 分鐘（US$5）。
    near(spend.write.usd, 13)
    near(usdOf(spend), 37.2)
    expect(tokensOf(spend)).toBe(5 * MILLION)
  })

  test('官方定價頁的例子：4 萬快取讀取、1 萬輸入、1.5 萬輸出', () => {
    const spend = spendOf(
      'claude-opus-5-6',
      usage({ input_tokens: 10_000, output_tokens: 15_000, cache_read_input_tokens: 40_000 }),
    )

    near(usdOf(spend), 0.04 + 0.008 + 0.3)
  })

  test('Haiku 5.5 單次輸入超過 10 萬 token 才漲價', () => {
    near(usdOf(spendOf('claude-haiku-5-5', usage({ cache_read_input_tokens: 100_000 }))), 0.001)
    near(usdOf(spendOf('claude-haiku-5-5', usage({ cache_read_input_tokens: 100_001 }))), 0.00500005)
  })

  test('快速模式是兩倍', () => {
    near(usdOf(spendOf('claude-opus-5-5', usage({ output_tokens: MILLION }), true)), 40)
  })

  test('模型代號帶日期或 [1m] 也查得到價', () => {
    expect(priceOf('claude-haiku-4-5-20251001')?.name).toBe('Haiku 4.5')
    expect(priceOf('claude-opus-5-6[1m]')?.name).toBe('Opus 5.6')
  })

  test('沒有單價的模型只算 token', () => {
    const spend = spendOf('claude-next-9', usage({ output_tokens: 500 }))

    expect(usdOf(spend)).toBe(0)
    expect(tokensOf(spend)).toBe(500)
    expect(nameOf('claude-next-9')).toBe('claude-next-9')
  })
})

describe('訂閱費換算', () => {
  test('活動期間從 12/21 11:00 到 1/3 16:00（太平洋時間）算一半', () => {
    const times = ['2026-12-21T18:59:59Z', '2026-12-21T19:00:00Z', '2027-01-03T23:59:59Z', '2027-01-04T00:00:00Z']

    expect(times.map(time => countsAt(Date.parse(time)))).toEqual([1, 0.5, 0.5, 1])
  })

  test('週費是年費除以一年的週數', () => {
    near(weeklyFee('ultra'), (200 * 12 * 7) / 365.25)
  })
})

describe('本週步調', () => {
  const resetsAt = '2027-01-01T05:00:00Z'
  const start = Date.parse('2026-12-25T05:00:00Z')
  const at = (days: number) => start + days * 86_400_000

  test('用得比時間快才警告，快 10 個百分點以上更嚴重', () => {
    const level = (percentUsed: number) => paceOf({ percentUsed, resetsAt }, at(3.5))?.level

    expect([40, 50, 51, 60].map(level)).toEqual(['calm', 'calm', 'fast', 'risky'])
  })

  test('剛重置時 1% 的四捨五入不算太快，也先不預估', () => {
    const pace = paceOf({ percentUsed: 2, resetsAt }, at(0.05))

    expect(pace?.level).toBe('calm')
    expect(pace?.projected).toBeUndefined()
  })

  test('預估重置時用到多少；會提前用完就算出時間', () => {
    near(paceOf({ percentUsed: 30, resetsAt }, at(3.5))?.projected ?? 0, 0.6)
    // 兩天用掉一半，四天就用完。
    expect(paceOf({ percentUsed: 50, resetsAt }, at(2))?.runsOutAt).toBe(at(4))
    expect(paceOf({ percentUsed: 100, resetsAt }, at(6))?.runsOutAt).toBeUndefined()
  })

  test('沒有重置時間、或已經過了，就不判斷', () => {
    expect(paceOf({ percentUsed: 5 }, at(1))).toBeUndefined()
    expect(paceOf({ percentUsed: 5, resetsAt }, at(8))).toBeUndefined()
  })
})

describe('數字的寫法', () => {
  test('token', () => {
    expect([0, 1234, 9999, 82_000, 1_234_567, 132_000_000].map(count)).toEqual([
      '0', '1,234', '9,999', '8.2 萬', '123 萬', '1.3 億',
    ])
  })

  test('金額', () => {
    expect([0, 0.0001, 0.0123, 3.456, 1234.5].map(dollars)).toEqual([
      'US$0', '<US$0.001', 'US$0.012', 'US$3.46', 'US$1,234.50',
    ])
    expect([0.0001, 0.1, 1.5, 100].map(usd => taiwanDollars(usd, 33))).toEqual([
      '<NT$0.01', 'NT$3.30', 'NT$49.5', 'NT$3,300',
    ])
  })

  test('百分比', () => {
    expect([0, 0.00001, 0.0039, 0.024, 0.235, 1].map(percent)).toEqual([
      '0%', '<0.01%', '0.39%', '2.4%', '24%', '100%',
    ])
  })

  test('時間', () => {
    expect([4_000, 59_000, 60_000, 754_000, 3_900_000].map(duration)).toEqual([
      '4 秒', '59 秒', '1 分', '13 分', '1 小時 5 分',
    ])
    const at = new Date(2026, 11, 25, 9, 5).getTime()
    expect(clock(at, at + 1000)).toBe('09:05')
    expect(clock(at, at + 86_400_000)).toBe('12/25 09:05')
  })

  test('標題截斷時中文算兩格', () => {
    expect(fit('有機會做成 mod 嗎', 10)).toBe('有機會做成…')
    expect(fit('hello', 10)).toBe('hello')
  })
})

describe('一次任務從哪裡開始', () => {
  test('你打的字、指令、排程都是新任務', () => {
    expect(titleOf('  做一個\n小工具 ')).toBe('做一個 小工具')
    expect(titleOf('<command-name>/model</command-name><command-args>opus</command-args>')).toBe('/model opus')
    expect(titleOf('<scheduled-task name="早安" file="x">內容</scheduled-task>')).toBe('排程：早安')
    expect(titleOf('<system-reminder>提醒</system-reminder>\n真正的問題')).toBe('真正的問題')
    expect(titleOf('if a < b 要怎麼寫')).toBe('if a < b 要怎麼寫')
  })

  test('系統自己接續的不是', () => {
    expect(titleOf('')).toBeUndefined()
    expect(titleOf('<task-notification><summary>x</summary></task-notification>')).toBeUndefined()
    expect(titleOf('<system-reminder>提醒</system-reminder>')).toBeUndefined()
  })
})

const at = (minute: number) => new Date(Date.UTC(2026, 11, 25, 10, minute)).toISOString()

const prompt = (uuid: string, minute: number, content: string, more: object = {}) =>
  JSON.stringify({
    type: 'user', uuid, timestamp: at(minute), turnOrigin: 'human', message: { content }, ...more,
  })

const reply = (id: string, minute: number, output: number, more: object = {}) =>
  JSON.stringify({
    type: 'assistant', uuid: `row-${id}-${output}`, timestamp: at(minute),
    message: { id, model: 'claude-opus-5-6', content: [], usage: { output_tokens: output, ...more } },
  })

describe('從對話紀錄補算', () => {
  test('同一則回應寫成好幾行，只算一次', () => {
    const reader = createReader(Infinity)
    reader.main(prompt('a', 0, '第一件事'))
    reader.main(reply('m1', 1, 10))
    reader.main(reply('m1', 1, 1000))
    reader.main(reply('m1', 1, 1000))
    const [task] = reader.tasks()

    expect(task?.main['claude-opus-5-6']?.output.tokens).toBe(1000)
    expect(task?.ms).toBe(60_000)
  })

  test('背景回報併進前一次任務，中間等待的時間不算', () => {
    const reader = createReader(Infinity)
    reader.main(prompt('a', 0, '第一件事'))
    reader.main(reply('m1', 2, 100))
    reader.main(prompt('n', 30, '<task-notification>好了</task-notification>', { turnOrigin: 'task_notification' }))
    reader.main(reply('m2', 31, 50))
    reader.main(prompt('b', 40, '第二件事'))
    reader.main(reply('m3', 41, 7))
    const tasks = reader.tasks()

    expect(tasks.map(task => task.title)).toEqual(['第一件事', '第二件事'])
    expect(tasks.map(task => task.main['claude-opus-5-6']?.output.tokens)).toEqual([150, 7])
    expect(tasks.map(task => task.ms / 60_000)).toEqual([3, 1])
  })

  test('別的對話派工開的對話，用派工內容當標題；/model 這類指令不算任務', () => {
    const reader = createReader(Infinity)
    reader.main(prompt('a', 0, 'Task (from the session that started this one):\n整理帳號', { turnOrigin: 'host_synthetic' }))
    reader.main(reply('m1', 1, 10))
    reader.main(prompt('b', 2, '<command-name>/model</command-name>', { turnOrigin: undefined }))
    reader.main(reply('m2', 3, 20))
    const tasks = reader.tasks()

    expect(tasks.map(task => task.title)).toEqual(['整理帳號'])
    expect(tasks[0]?.main['claude-opus-5-6']?.output.tokens).toBe(30)
  })

  test('子代理跑過頭，還是算在派它出去的那一次任務', () => {
    const reader = createReader(Infinity)
    reader.main(prompt('a', 0, '派代理'))
    reader.main(prompt('b', 10, '別的事'))
    reader.main(reply('m1', 11, 1))
    const read = reader.agent()
    read(prompt('x', 1, '代理的工作'))
    read(reply('s1', 2, 100))
    read(reply('s2', 12, 100))
    const [first, second] = reader.tasks()

    expect(first?.agents['claude-opus-5-6']?.output.tokens).toBe(200)
    expect(second?.agents).toEqual({})
  })

  test('壓縮摘要、工具結果、壞掉的行、裝上面板之後的都不算', () => {
    const reader = createReader(Date.parse(at(20)))
    reader.main(prompt('a', 0, '第一件事'))
    reader.main(prompt('c', 1, 'This session is being continued', { isCompactSummary: true }))
    reader.main(JSON.stringify({ type: 'user', timestamp: at(2), message: { content: [{ type: 'tool_result' }] } }))
    reader.main('{"type":"assistant","usage" 壞掉')
    reader.main(reply('m1', 3, 5))
    reader.main(prompt('z', 21, '之後的'))
    reader.main(reply('m9', 22, 999))
    const tasks = reader.tasks()

    expect(tasks.map(task => task.title)).toEqual(['第一件事'])
    expect(tasks[0]?.main['claude-opus-5-6']?.output.tokens).toBe(5)
  })
})

describe('用帳號實際的百分比校正一週總用量', () => {
  const look = { plan: 'ultra', allowances: {} } as unknown as Look
  const week = (percentUsed: number) => ({ percentUsed, resetsAt: '2027-01-01T05:00:00.000Z' })

  test('帳號說用掉 8%，這台記到 204 美元，一週至少有 2,400', () => {
    const learned = learnFrom(look, week(8), 204)
    expect(learned?.allowance).toBe(2400)
    const next = { ...look, learned: learned ?? null }
    expect(allowanceOf(next)).toBe(2400)
    // 各方案一起放大，換算到別的方案的倍數不變。
    near(shareOn(0.1, next, 'max') / shareOn(0.1, look, 'max'), allowanceOf(next) / 2045 / (allowanceOf(next, 'max') / 785))
  })

  test('比預設小不採用：可能是別的裝置用掉的', () => {
    const next = { ...look, learned: learnFrom(look, week(50), 100) ?? null }
    expect(correction(next)).toBe(1)
    expect(allowanceOf(next)).toBe(2045)
  })

  test('用太少看不準、用滿之後走加購額度，都不校正', () => {
    expect(learnFrom(look, week(4), 500)).toBeUndefined()
    expect(learnFrom(look, week(100), 5000)).toBeUndefined()
  })

  test('差不多就不改，數字才不會一直跳；自己填的數字優先', () => {
    const learned = learnFrom(look, week(8), 204) ?? null
    expect(learnFrom({ ...look, learned }, week(8), 206)).toBeUndefined()
    expect(learnFrom({ ...look, learned }, week(8), 230)).toBeDefined()
    expect(allowanceOf({ ...look, learned, allowances: { ultra: 3000 } })).toBe(3000)
  })
})

test('對話名稱：自己取的優先，拿最後一次的；寫到一半就不算', () => {
  const custom = (customTitle: string) => JSON.stringify({ type: 'custom-title', customTitle, sessionId: 'a' })
  const auto = JSON.stringify({ type: 'ai-title', aiTitle: '自動取的', sessionId: 'a' })
  expect(titleIn(`${custom('舊名')}\n${custom('新名')}\n${auto}\n`)).toBe('新名')
  expect(titleIn(`{"type":"user"}\n${auto}`)).toBe('自動取的')
  expect(titleIn(custom('新名').slice(0, 30))).toBeUndefined()
  // 對話內容裡提到的不算。
  expect(titleIn(JSON.stringify({ type: 'user', text: custom('假的') }))).toBeUndefined()
})
