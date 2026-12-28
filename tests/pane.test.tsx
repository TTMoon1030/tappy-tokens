import type { On, PromptOrigin } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { isByPerson, isCall } from '../hooks/call'
import { count, duration } from '../hooks/format'
import { guess, say, speak, stored, storedTitle } from '../hooks/lang'
import { noteOf } from '../hooks/mood'
import { cook, kitchen } from '../hooks/kitchen'
import { office, typist } from '../hooks/office'
import { folderNext } from '../hooks/renew'
import { pilot, saucer } from '../hooks/saucer'
import { sceneOf } from '../hooks/stage'
import { filmOf, robot } from '../hooks/robot'
import { coffeeCups, dayBars, fuelGauge, stageDot } from '../hooks/scenery'
import { compared, fuelWords, helperTip, inCoffee, tipOf } from '../hooks/simple'
import { VERSION } from '../hooks/version'
import type { MoodKind } from '../types'

const HOME = 'C:/Users/me/.claude'
/** 引擎在 Windows 給的是反斜線的路徑。 */
const LOG = `${HOME}/projects/D--work/s1.jsonl`.replaceAll('/', '\\')
const SAVED = `${HOME}/tappy-tokens/s1.json`
const START = new Date(2026, 11, 25, 10, 0).getTime()
const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

const pane = (more: object = {}) =>
  ({
    plugin: 'tappy-tokens',
    component: 'Pane',
    requestId: 'tappy-tokens',
    props: {
      title: '任務用量',
      isFocused: false,
      bodyColumns: 48,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 40 },
      view: {},
      ...more,
    },
  }) as const

const usage = (output: number, model = 'claude-opus-5-6') => ({
  model,
  input_tokens: 0,
  output_tokens: output,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
})

/** 站在引擎的位置：檔案、時鐘、帳本都在記憶體裡。 */
const engine = (on: On, files: Record<string, string> = {}, stored: Record<string, unknown> = API) => {
  const world = {
    week: undefined as number | undefined, id: 's1', cost: 0, files: { ...files }, panes: [] as string[], mtimeMs: START,
    isListBroken: false, tools: [] as string[], plan: undefined as object | undefined, surfaces: ['desktop'] as ('desktop' | 'terminal')[], calls: { list: 0, read: 0 },
    answers: [] as ReturnType<typeof usage>[], isLogBroken: false, log: LOG, cwd: 'D:\\work\\rx',
    tokens: 200_000, compacted: undefined as object | undefined, compact: async (): Promise<unknown> => undefined, toasts: [] as string[], notices: [] as { text: string; untilBack?: boolean }[],
    /** 跨對話記住的設定；測試可以直接改，當作別的對話改的。 */
    kept: { ...stored } as Record<string, unknown>,
    /** 硬碟上的踢踢是哪一版；測試可以直接改，當作剛更新完。 */
    release: undefined as string | undefined, draft: '',
  }
  const encoder = new TextEncoder()
  const key = (path: string) => {
    const plain = path.replaceAll('\\', '/')

    // 引擎會照所在的系統補全路徑：Windows 幫 /Users 加上磁碟代號，Mac 和 Linux 把 C:/ 當成相對路徑、
    // 前面接上目前的資料夾。測試兩種路徑都要能在任何系統上跑，所以把補上去的拿掉。
    return world.log.startsWith('/') ? plain.replace(/^[A-Z]:/, '') : plain.replace(/^.*?(?=[A-Z]:\/)/, '')
  }
  const held = () => new Map(Object.entries(world.files).map(([path, text]) => [key(path), text]))
  const clock = mock.clock(on, { now: START })
  on('store.get', (_, e) => ({ value: world.kept[e.key] as never }))
  on('store.set', (_, e) => {
    world.kept[e.key] = e.value

    return { value: undefined }
  })

  on('command.run', { command: 'compact' }, async () => {
    if (world.compacted === undefined) {
      return { deny: '現在不行' } as never
    }

    await world.compact()

    return { value: { text: '' } } as never
  })
  on('prompt.read', () => ({ value: { text: world.draft, cursor: 0 } }))
  on('prompt.fill', (_, e) => {
    world.draft = e.text

    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('command.register', () => ({ value: { command: 'tappy-tokens' } }))
  on('ui.open', (_, e) => {
    world.panes.push(e.id)

    return { value: { isPlaced: true } }
  })
  on('ui.close', (_, e) => {
    world.panes = world.panes.filter(id => id !== e.id)

    return { value: undefined }
  })
  on('ui.toast', (_, e) => {
    world.toasts.push(e.text ?? '')

    return { value: undefined }
  })
  on('ui.notify', (_, e) => {
    world.notices.push({ text: e.text, untilBack: e.untilBack })

    return { value: { isSent: true, channel: 'client' as const } }
  })
  on('session.compact', () => world.compacted as { skip: string })
  on('ui.panes', () => ({
    value: world.panes.map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })),
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: world.id }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('session.surfaces', () => ({ value: world.surfaces }))
  on('session.cwd', () => ({ value: world.cwd }))
  on('session.info', () => ({ value: { transcriptPath: world.log.replace('s1', world.id) } }))
  on('session.usage', () => ({
    value: {
      startedAt: START, context: { window: 1_000_000, tokens: world.tokens }, cost: { usd: world.cost },
      rateLimits: world.week === undefined ? [] : [
        { kind: 'five_hour', percentUsed: 88 },
        { kind: 'seven_day', percentUsed: world.week, resetsAt: new Date(START + 3_600_000).toISOString() },
      ],
    },
  }))
  on('fs.exists', (_, e) => ({
    value: [...held().keys()].some(path => path === key(e.path) || path.startsWith(`${key(e.path)}/`)),
  }))
  on('fs.stat', (_, e) => ({
    value: {
      kind: 'file', size: encoder.encode(held().get(key(e.path)) ?? '').length,
      mtimeMs: START, isLink: false, version: 1,
    },
  }))
  on('fs.list', (_, e) => {
    world.calls.list += 1

    if (world.isListBroken) {
      return { deny: '沒有權限' }
    }

    const inside = `${key(e.path ?? '')}/`
    const names = [...held().keys()].filter(path => path.startsWith(inside)).map(path => path.slice(inside.length))

    return {
      value: [...new Set(names.map(name => name.split('/')[0] ?? ''))].map(name => {
        const text = held().get(inside + name)

        return {
          name, kind: text === undefined ? ('dir' as const) : ('file' as const),
          size: encoder.encode(text ?? '').length, mtimeMs: world.mtimeMs, isLink: false,
        }
      }),
    }
  })
  on('fs.read', (_, e) => {
    // 看硬碟上是哪一版，不算在讀用量紀錄裡。
    if (e.path.replaceAll('\\', '/').endsWith('.claude-plugin/plugin.json')) {
      return { value: world.release === undefined ? '' : JSON.stringify({ version: world.release }) }
    }

    world.calls.read += 1

    if (world.isLogBroken && e.path.endsWith('.jsonl')) {
      return { deny: '讀不到' }
    }

    const bytes = encoder.encode(held().get(key(e.path)) ?? '')
    const from = e.offset ?? 0

    return { value: new TextDecoder().decode(bytes.slice(from, from + (e.length ?? bytes.length))) }
  })
  on('fs.write', (_, e) => {
    world.files[key(e.path)] = e.text

    return { value: undefined }
  })
  on('fs.remove', (_, e) => {
    world.files = Object.fromEntries(Object.entries(world.files).filter(([path]) => key(path) !== key(e.path)))

    return { value: undefined }
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.step', async function* (_, e) {
    return {
      turnId: e.turnId, index: e.index, answer: '', toolUses: [
        ...(world.plan ? [{ name: 'mcp__ccd_turn__update_plan', input: world.plan }] : []),
        ...world.tools.map(name => ({ name, input: {} })),
      ],
      stopReason: 'end_turn' as const, usage: world.answers.shift() ?? null,
    }
  })
  on('turn.complete', (_, e) => ({ text: e.answer }))

  return { world, clock }
}

type World = ReturnType<typeof engine>['world']

const API = { settings: { basis: 'api', isExpert: true } }
const EXPERT = { settings: { isExpert: true } }
/** 還沒選過任何設定，但語言固定是中文；完全沒有設定的話會照電腦猜，在英文系統上就變成英文。 */
const FIRST = { settings: {} }

const start = ($: Engine) =>
  $.session.start({ cwd: 'D:\\work\\rx', surface: 'desktop', isInteractive: true })

/** 跑一步：帳本跟著長，除非這一步的錢另外算。 */
const step = async ($: Engine, world: World, output: number, turnId: string, agentId?: string) => {
  world.answers.push(usage(output))
  world.cost += (output * 20) / 1_000_000
  const loop = agentId === undefined ? {} : { agentId }
  const stream = $.turn.step({ turnId, index: 0, model: 'claude-opus-5-6', messageCount: 1, ...loop })

  for await (const _ of stream) {
    // 只需要讓它跑完。
  }
}

const finish = ($: Engine, turnId: string, durationMs: number) =>
  $.turn.complete({ turnId, answer: '', durationMs, isAborted: false, reason: 'answer' })

const ask = async ($: Engine, world: World, text: string, output: number, turnId: string) => {
  await $.turn.start({ turnId, text })
  await step($, world, output, turnId)
  await finish($, turnId, 120_000)
}

test('每次任務列出 token 與成本，四種介面都畫得出來', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await ask($, world, '第一件事', 50_000, 't1')
  await ask($, world, '第二件事', 100_000, 't2')

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...pane(), surface })

    // 15 萬輸出 token × US$20／百萬 ＝ US$3；匯率 33.1。
    expect(await ui.find({ type: 'Text', text: /^NT\$99\.3$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /US\$3\.00 · 2 次任務 · 15\.0 萬 token/ })).toBeDefined()
    expect((await ui.find({ key: 'task-t2' }))?.props['label']).toBe('▾ 第二件事')
    expect((await ui.find({ key: 'task-t1' }))?.props['label']).toBe('▸ 第一件事')
    expect(await ui.find({ type: 'Text', text: /10:00 · 2 分 · 10\.0 萬 token/ })).toBeDefined()
    // 展開的那一個有單價：US$20 × 33.1。
    expect(await ui.find({ type: 'Text', text: /^10\.0 萬 × NT\$662$/ })).toBeDefined()
    await ui.unmount()
  }
})

test('按任務標題換一個展開，再按一次收起來', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await ask($, world, '第一件事', 10, 't1')
  await ask($, world, '第二件事', 10, 't2')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  const labels = async () => [
    (await ui.find({ key: 'task-t2' }))?.props['label'],
    (await ui.find({ key: 'task-t1' }))?.props['label'],
  ]

  await ui.press({ key: 'task-t1' })
  expect(await labels()).toEqual(['▸ 第二件事', '▾ 第一件事'])
  await ui.press({ key: 'task-t1' })
  expect(await labels()).toEqual(['▸ 第二件事', '▸ 第一件事'])
  await ui.unmount()
})

test('換幣別、改匯率，下一個對話還記得', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await ask($, world, '第一件事', 100_000, 't1')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'tab-settings' })
  expect(await ui.find({ type: 'Text', text: /每百萬 token（台幣）/ })).toBeDefined()

  await ui.input({ key: 'rate', text: '30' })
  await ui.press({ key: 'tab-now' })
  expect(await ui.find({ type: 'Text', text: /^NT\$60\.0$/ })).toBeDefined()

  await ui.press({ key: 'tab-settings' })
  await ui.press({ key: 'currency-usd' })
  await start($)
  await ui.press({ key: 'tab-now' })
  expect(await ui.find({ type: 'Text', text: /^US\$2\.00$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /NT\$60\.0 · / })).toBeDefined()
  await ui.unmount()
})

test('預設照訂閱費分攤，並寫出佔週用量的百分比；可以換方案、改一週總用量', async ($, on) => {
  const { world } = engine(on, {}, EXPERT)
  world.week = 7
  await start($)
  // 500 萬輸出 token ＝ US$100，活動期間算 US$50。
  await ask($, world, '第一件事', 5_000_000, 't1')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  // 50 ÷ 2045 ＝ 2.4%，乘上 Ultra 週費 US$46.00 ＝ US$1.12。
  expect(await ui.find({ type: 'Text', text: /^週用量 2\.4%$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^US\$1\.12 · 1 次任務/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /帳號本週 7%/ })).toBeDefined()
  expect(await ui.find({ type: 'Box', text: /^照 API 定價NT\$3,310$/ })).toBeDefined()

  await ui.press({ key: 'tab-settings' })
  expect(await ui.find({ type: 'Box', text: /^額度重置11:00$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /用量只算一半，已經算進去/ })).toBeDefined()
  await ui.input({ key: 'allowance', text: '2,000' })
  await ui.press({ key: 'currency-usd' })
  await ui.press({ key: 'tab-now' })
  expect(await ui.findAll({ type: 'Text', text: /^US\$1\.15$/ })).toHaveLength(3)
  expect(await ui.findAll({ type: 'Text', text: /^週用量 2\.5%$/ })).toHaveLength(2)

  await ui.press({ key: 'tab-past' })
  expect(await ui.findAll({ type: 'Text', text: /^US\$1\.15$/ })).toHaveLength(4)
  expect(await ui.findAll({ type: 'Text', text: /^週用量 2\.5%$/ })).toHaveLength(3)

  // 換回 API 定價：金額變，週用量的百分比不變。
  await ui.press({ key: 'tab-settings' })
  await ui.press({ key: 'basis-api' })
  await ui.press({ key: 'tab-past' })
  expect(await ui.findAll({ type: 'Text', text: /^US\$100\.00$/ })).toHaveLength(4)
  expect(await ui.findAll({ type: 'Text', text: /^週用量 2\.5%$/ })).toHaveLength(3)

  // Pro 用自己的預設值，不受剛才改的 Ultra 影響；50 ÷ 213 × US$4.60 ＝ US$1.08。
  await ui.press({ key: 'tab-settings' })
  await ui.press({ key: 'basis-plan' })
  await ui.press({ key: 'plan-pro' })
  await start($)
  await ui.press({ key: 'tab-now' })
  expect(await ui.find({ type: 'Text', text: /^US\$1\.08$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^週用量 23%$/ })).toBeDefined()
  await ui.unmount()
})

test('同樣的用量換成各方案，各佔週用量幾 %', async ($, on) => {
  const { world } = engine(on, {}, EXPERT)
  await start($)
  // 500 萬輸出 token，活動期間算 US$50：÷213、÷785、÷2045。
  await ask($, world, '第一件事', 5_000_000, 't1')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  const rows = async () => [
    await ui.find({ type: 'Box', text: /^Pro.*$/ }),
    await ui.find({ type: 'Box', text: /^Max.*$/ }),
    await ui.find({ type: 'Box', text: /^Ultra（目前）.*$/ }),
  ].map(row => row?.text)

  expect(await rows()).toEqual(['Pro23%', 'Max6.4%', 'Ultra（目前）2.4%'])
  await ui.press({ key: 'tab-past' })
  expect(await rows()).toEqual(['Pro23%', 'Max6.4%', 'Ultra（目前）2.4%'])

  await ask($, world, '大工程', 25_000_000, 't2')
  await ui.press({ key: 'tab-now' })
  expect((await rows())[0]).toBe('Pro117%，超過一週額度')
  await ui.unmount()
})

test('本週步調：用太快會說什麼時候用完，按鈕也提醒剩多少', async ($, on) => {
  const { world } = engine(on, {}, EXPERT)
  // 重置在一小時後，這一週已經過了 99%。
  world.week = 84
  await start($)
  await ask($, world, '第一件事', 10, 't1')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^用得比時間慢$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^時間過了 99% · 額度用了 84%$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^照這速度，重置時約 85% · 11:00 重置$/ })).toBeDefined()
  await ui.unmount()

  const button = await $.ui.mount({ ...band, surface: 'desktop' })
  expect(String((await button.find({ key: 'toggle' }))?.props['label'])).toMatch(/ · 本週剩 16%$/)
  await button.unmount()
})

test('補算舊對話：只補沒記過的，每天的長條圖跟著有資料；真的打開時重新補算', async ($, on) => {
  const old = (title: string, minute: number) =>
    row('user', minute, { content: title }, { turnOrigin: 'human', cwd: 'D:\\old\\blog' }) +
    row('assistant', minute + 1, { id: `m-${title}`, model: 'claude-opus-5-6', content: [], usage: { output_tokens: 50_000 } })
  const { world, clock } = engine(on, {
    [`${HOME}/projects/D--old/o1.jsonl`]: old('以前的事', 1),
    [`${HOME}/projects/D--old/o2.jsonl`]: '壞掉的檔',
  })
  await start($)
  await ask($, world, '這裡的事', 100_000, 't1')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'tab-past' })
  await ui.press({ key: 'import' })

  expect(await ui.find({ type: 'Button', text: /^以前的事 ›$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: / · blog · 1 次任務/ })).toBeDefined()
  expect(await ui.find({ key: 'import' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^最高 12\/25 NT\$99\.3$/ })).toBeDefined()
  expect(world.files[`${HOME}/tappy-tokens/o2.json`]).toBeUndefined()

  // 之後打開那個對話：紀錄變長了，要重新補算，不是沿用補算時的舊進度。
  world.files[`${HOME}/projects/D--work/o1.jsonl`] = old('以前的事', 1) + old('後來的事', 5)
  world.id = 'o1'
  world.cost = 0
  await start($)
  await clock.advance(2000)
  await ui.press({ key: 'tab-now' })
  expect(await ui.find({ type: 'Button', text: /後來的事/ })).toBeDefined()
  await ui.unmount()
})

test('終端機的每天用量用方塊字畫', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await ask($, world, '第一件事', 1000, 't1')
  const ui = await $.ui.mount({ ...pane(), surface: 'terminal' })
  await ui.press({ key: 'tab-past' })
  expect(await ui.find({ type: 'Text', text: /^▁{13}█$/ })).toBeDefined()
  await ui.unmount()
})

test('匯率亂填不會改到', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await ask($, world, '第一件事', 100_000, 't1')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'tab-settings' })
  await ui.input({ key: 'rate', text: '三十' })
  expect(world.toasts).toHaveLength(1)
  await ui.press({ key: 'tab-now' })
  expect(await ui.find({ type: 'Text', text: /^NT\$66\.2$/ })).toBeDefined()
  await ui.unmount()
})

test('子代理算在派它出去的任務；帳上多出來的錢列成「其他」', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await $.turn.start({ turnId: 't1', text: '派代理' })
  await $.turn.start({ turnId: 'a-run', text: '代理的工作', agentId: 'a1' })
  await step($, world, 1000, 't1')
  world.cost += 0.5
  await finish($, 't1', 1000)

  // 代理還在跑，你已經問了下一件事。
  await $.turn.start({ turnId: 't2', text: '別的事' })
  await step($, world, 50_000, 'a-run', 'a1')
  await step($, world, 2000, 't2')
  await finish($, 't2', 1000)

  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'task-t1' })
  // 0.02（主對話）＋1（代理）＋0.5（其他）＝ US$1.52 → NT$50.3
  expect(await ui.findAll({ type: 'Text', text: /^NT\$50\.3$/ })).toHaveLength(1)
  expect(await ui.find({ type: 'Box', text: /^其中子代理與背景工作NT\$33\.1$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^搜尋、壓縮對話等$/ })).toBeDefined()

  await ui.press({ key: 'task-t2' })
  expect(await ui.find({ type: 'Text', text: /搜尋、壓縮/ })).toBeUndefined()
  await ui.unmount()
})

test('背景工作回報接續的一輪，併進同一次任務', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await ask($, world, '第一件事', 10, 't1')
  await ask($, world, '<task-notification>好了</task-notification>', 10, 't2')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })

  expect(await ui.find({ type: 'Text', text: /1 次任務/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /4 分 · 20 token/ })).toBeDefined()
  await ui.unmount()
})

test('單價表沒有的模型會說出來，成本改用 Claude Code 的估算', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await $.turn.start({ turnId: 't1', text: '用新模型' })
  world.answers.push(usage(1000, 'claude-next-9'))
  world.cost += 0.25

  for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-next-9', messageCount: 1 })) {
    // 只需要讓它跑完。
  }

  await finish($, 't1', 1000)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /單價表沒有 claude-next-9/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /US\$0\.250 · 1 次任務 · 1,000 token/ })).toBeDefined()
  await ui.unmount()
})

const row = (type: string, minute: number, message: object, more: object = {}) =>
  `${JSON.stringify({
    type, uuid: `${type}-${minute}`, timestamp: new Date(START - (600 - minute) * 1000).toISOString(),
    message, ...more,
  })}\n`

test('裝上面板之前的任務會補算，超長的行和切在中間的中文都不影響', async ($, on) => {
  const filler = Array.from({ length: 30_000 }, (_, i) =>
    row('user', 3, { content: [{ type: 'tool_result', content: `第 ${i} 行，把檔案撐過兩百萬位元組的中文內容` }] }),
  ).join('')
  const reply = (id: string, minute: number) =>
    row('assistant', minute, { id, model: 'claude-opus-5-6', content: [], usage: { output_tokens: 1000 } })
  const { world, clock } = engine(on, {
    [LOG]:
      row('user', 1, { content: '裝上之前的事' }, { turnOrigin: 'human' }) +
      reply('m1', 2) +
      row('user', 2, { content: [{ type: 'tool_result', content: 'ab長'.repeat(1_300_000) }] }) +
      reply('m2', 3) +
      filler +
      reply('m3', 4),
    [`${LOG.replace('.jsonl', '')}/subagents/agent-1.jsonl`]:
      row('user', 2, { content: '代理的工作' }) + reply('s1', 3),
  })
  await start($)
  await clock.advance(2000)
  await ask($, world, '裝上之後的事', 500, 't1')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })

  expect(await ui.find({ type: 'Text', text: /2 次任務 · 4,500 token/ })).toBeDefined()
  await ui.press({ key: 'task-user-1' })
  expect(await ui.find({ type: 'Box', text: /^其中子代理與背景工作NT\$0\.66$/ })).toBeDefined()
  await ui.unmount()

  const saved = JSON.parse(world.files[SAVED] ?? '{}')
  expect(saved.tasks).toHaveLength(2)
  expect(saved.folder).toBe('rx')
})

test('補算還沒好就自動接續的一輪，補算完會併回前一次任務', async ($, on) => {
  const { world, clock } = engine(on, {
    [LOG]:
      row('user', 1, { content: '以前的事' }, { turnOrigin: 'human' }) +
      row('assistant', 2, { id: 'm1', model: 'claude-opus-5-6', content: [], usage: { output_tokens: 1000 } }),
  })
  await start($)
  await $.turn.start({ turnId: 't1', text: '<task-notification>好了</task-notification>' })
  await step($, world, 500, 't1')
  await clock.advance(2000)
  await step($, world, 70, 't1')
  await finish($, 't1', 1000)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })

  expect(await ui.find({ type: 'Text', text: /1 次任務 · 1,570 token/ })).toBeDefined()
  expect((await ui.find({ key: 'task-user-1' }))?.props['label']).toBe('▾ 以前的事')
  await ui.unmount()
})

test('對話紀錄讀不到時，面板會說沒有補算', async ($, on) => {
  const { world, clock } = engine(on, { [LOG]: row('user', 1, { content: '以前的事' }) })
  world.isLogBroken = true
  await start($)
  await clock.advance(2000)
  await ask($, world, '新的事', 10, 't1')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })

  expect(await ui.find({ type: 'Text', text: /讀不到對話紀錄/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /1 次任務/ })).toBeDefined()
  await ui.unmount()
})

test('重開同一個對話讀存檔，不再補算', async ($, on) => {
  const task = {
    id: 'old', title: '昨天的事', startedAt: START - 86_400_000, ms: 60_000, runningSince: START - 1,
    main: { 'claude-opus-5-6': {
      output: { tokens: 10, usd: 2 }, write: { tokens: 0, usd: 0 },
      read: { tokens: 0, usd: 0 }, input: { tokens: 0, usd: 0 },
    } },
    agents: {}, other: 0,
  }
  const { clock } = engine(on, {
    [LOG]: row('user', 1, { content: '不該出現' }, { turnOrigin: 'human' }),
    [SAVED]: JSON.stringify({ version: 1, id: 's1', folder: 'rx', tasks: [task], note: '' }),
  })
  await start($)
  await clock.advance(2000)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })

  expect(await ui.find({ type: 'Text', text: /12\/24 10:00 · 1 分 · 10 token/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', text: /不該出現/ })).toBeUndefined()
  await ui.unmount()
})

test('/clear 之後從頭開始，前一個對話留在「所有對話」', async ($, on) => {
  const { world } = engine(on)
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  await start($)
  await ask($, world, '第一個對話的事', 100_000, 't1')
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } })
  world.id = 's2'
  world.cost = 0
  await ask($, world, '第二個對話的事', 50_000, 't2')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /1 次任務 · 5\.0 萬 token/ })).toBeDefined()

  await ui.press({ key: 'tab-past' })
  // 今天、7 天、30 天都是 US$3 → NT$99.3。
  expect(await ui.findAll({ type: 'Text', text: /^NT\$99\.3$/ })).toHaveLength(3)
  expect(await ui.find({ type: 'Button', text: /^第一個對話的事 ›$/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', text: /^第二個對話的事 ›$/ })).toBeDefined()
  await ui.unmount()
})

test('分支出來的對話抄了前文，歷史只算一次錢', async ($, on) => {
  const saved = (id: string, shift: number) =>
    JSON.stringify({
      version: 1, id, folder: 'rx', note: '',
      tasks: [{
        id: `${id}-1`, title: '同一件事', startedAt: START - 60_000 + shift, ms: 1, runningSince: null,
        main: {}, agents: {}, other: 1,
      }],
    })
  engine(on, {
    [`${HOME}/tappy-tokens/a.json`]: saved('a', 0),
    [`${HOME}/tappy-tokens/b.json`]: saved('b', 40),
  })
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'tab-past' })
  expect(await ui.find({ type: 'Box', text: /^今天NT\$33\.1週用量/ })).toBeDefined()
  await ui.unmount()
})

test('縮成小工具時只看最新一次任務', async ($, on) => {
  const { world } = engine(on)
  await start($)
  await ask($, world, '第一件事', 100_000, 't1')
  await $.turn.start({ turnId: 't2', text: '第二件事' })
  await step($, world, 50_000, 't2')
  const ui = await $.ui.mount({ ...pane({ placement: 'widget' }), surface: 'desktop' })

  expect(await ui.find({ type: 'Text', text: /^想一想 · 5\.0 萬 token · NT\$33\.1$/ })).toBeDefined()
  await ui.unmount()
})

const band = {
  plugin: 'tappy-tokens',
  component: 'AbovePrompt',
  requestId: 'band',
  props: {
    hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 5, bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 5 }, view: {},
  },
} as const

test('輸入框上方的按鈕顯示目前用量，按下去開關面板；面板不會自己打開', async ($, on) => {
  const { world, clock } = engine(on, {}, EXPERT)
  await start($)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...band, surface })
    expect((await ui.find({ key: 'toggle' }))?.props['label']).toBe(surface === 'terminal' ? '[•‿•] 踢踢 Tappy Tokens' : '踢踢 Tappy Tokens')
    await ui.unmount()
  }

  expect(world.panes).toEqual([])
  const ui = await $.ui.mount({ ...band, surface: 'desktop' })
  // 一步做完就更新，不用等整個任務結束。US$100 的一半 ÷ 2045。
  await $.turn.start({ turnId: 't1', text: '第一件事' })
  await step($, world, 5_000_000, 't1')
  expect((await ui.find({ key: 'toggle' }))?.props['label']).toBe('想一想 · 500 萬 token · NT$37.2')
  await finish($, 't1', 1000)
  expect((await ui.find({ key: 'toggle' }))?.props['label']).toBe('完成 · 這次 500 萬 token · NT$37.2')
  await clock.advance(9000)
  expect((await ui.find({ key: 'toggle' }))?.props['label']).toBe('500 萬 token · 週用量 2.4%')

  await ui.press({ key: 'toggle' })
  expect(world.panes).toEqual(['tappy-tokens'])
  await ui.press({ key: 'toggle' })
  expect(world.panes).toEqual([])
  await $.command.run({
    command: 'tappy-tokens', args: '', origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  expect(world.panes).toEqual(['tappy-tokens'])
  await ui.unmount()
})

test('面板停在「所有對話」時，別的對話有新用量會自己更新', async ($, on) => {
  const { world, clock } = engine(on)
  await start($)
  await ask($, world, '這裡的事', 50_000, 't1')
  world.panes.push('tappy-tokens')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'tab-past' })
  expect(await ui.find({ type: 'Button', text: /^別處的事 ›$/ })).toBeUndefined()

  world.files[`${HOME}/tappy-tokens/s9.json`] = JSON.stringify({
    version: 1, id: 's9', folder: 'other', note: '',
    tasks: [{ id: 'x', title: '別處的事', startedAt: START, ms: 1, runningSince: null, main: {}, agents: {}, other: 1 }],
  })
  world.mtimeMs += 1
  await clock.advance(16_000)
  expect(await ui.find({ type: 'Button', text: /^別處的事 ›$/ })).toBeDefined()
  await ui.unmount()
})

const storedTask = (title: string, startedAt: number, other: number) => ({
  id: `${title}-${startedAt}`, title, startedAt, ms: 1000, runningSince: null, main: {}, agents: {}, other,
})

const storedFile = (id: string, tasks: object[]) =>
  ({ [`${HOME}/tappy-tokens/${id}.json`]: JSON.stringify({ version: 1, id, folder: 'rx', note: '', tasks }) })

test('所有對話：同名排程併成一列、可以照花費排序，點進去看每次任務再退回來', async ($, on) => {
  engine(on, {
    ...storedFile('a', [
      storedTask('太久以前', START - 31 * 86_400_000, 99),
      storedTask('寫文案', START - 9_000_000, 5), storedTask('改標題', START - 8_000_000, 1),
    ]),
    ...storedFile('b', [storedTask('排程：日報', START - 5_000_000, 1)]),
    ...storedFile('c', [storedTask('排程：日報', START - 1_000_000, 1)]),
  })
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'tab-past' })
  const titles = async () =>
    (await ui.findAll({ type: 'Button' })).map(button => String(button.props['label'])).filter(label => label.endsWith('›'))

  expect(await titles()).toEqual(['排程：日報 ›', '寫文案 ›'])
  expect(await ui.find({ type: 'Text', text: /rx · 跑了 2 次$/ })).toBeDefined()
  await ui.press({ key: 'sort-cost' })
  expect(await titles()).toEqual(['寫文案 ›', '排程：日報 ›'])

  await ui.press({ key: 'past-a' })
  expect(await ui.find({ type: 'Button', text: /改標題/ })).toBeDefined()
  // 30 天以前的不算，才跟上面的合計對得起來。
  expect(await ui.find({ type: 'Button', text: /太久以前/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /2 次任務/ })).toBeDefined()
  await ui.press({ key: 'back' })
  expect(await titles()).toHaveLength(2)
  await ui.unmount()
})

test('所有對話讀不到時說明原因，可以再試一次', async ($, on) => {
  const { world } = engine(on, storedFile('a', [storedTask('寫文案', START - 1000, 1)]))
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  world.isListBroken = true
  await ui.press({ key: 'tab-past' })
  expect(await ui.find({ type: 'Text', text: /^讀不到用量紀錄/ })).toBeDefined()
  world.isListBroken = false
  await ui.press({ key: 'retry' })
  expect(await ui.find({ type: 'Button', text: /^寫文案 ›$/ })).toBeDefined()
  await ui.unmount()
})

test('沒有新用量就不重讀存檔；面板關著時什麼都不做', async ($, on) => {
  const { world, clock } = engine(on, storedFile('a', [storedTask('寫文案', START - 1000, 1)]))
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'tab-past' })
  const before = { ...world.calls }
  await clock.advance(60_000)
  expect(world.calls).toEqual(before)

  world.panes.push('tappy-tokens')
  await clock.advance(60_000)
  expect(world.calls.read).toBe(before.read)
  await ui.unmount()
})

test('可以藏起輸入框上方的按鈕；下指令打開面板，回覆的字不給 Claude 讀', async ($, on) => {
  const { world } = engine(on)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'tab-settings' })
  await ui.press({ key: 'seat-off' })
  expect(await ui.find({ type: 'Text', text: /輸入 \/tt 或 Call TT/ })).toBeDefined()
  await ui.unmount()
  const button = await $.ui.mount({ ...band, surface: 'desktop' })
  expect(await button.find({ key: 'toggle' })).toBeUndefined()
  await button.unmount()

  const answer = await $.command.run({
    command: 'tappy-tokens', args: '', origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  expect(answer.isTextDisplayOnly).toBe(true)
  expect(world.panes).toEqual(['tappy-tokens'])
})

test('進場動畫只在剛打開時播，之後更新不重播；尊重減少動態的設定', async ($, on) => {
  const { world, clock } = engine(on)
  world.week = 30
  await start($)
  await ask($, world, '第一件事', 1000, 't1')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'tab-now' })
  const ringSource = async () =>
    String((await ui.findAll({ type: 'Svg' })).find(svg => svg.props['width'] === 64)?.props['source'])

  expect(await ringSource()).toContain('prefers-reduced-motion:no-preference')
  await clock.advance(2000)
  await ask($, world, '第二件事', 1000, 't2')
  expect(await ringSource()).not.toContain('<style>')
  await ui.unmount()
})

test('一週總用量改過之後可以恢復預設', async ($, on) => {
  engine(on)
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'tab-settings' })
  expect(await ui.find({ key: 'reset-allowance' })).toBeUndefined()
  await ui.input({ key: 'allowance', text: '999' })
  await ui.press({ key: 'reset-allowance' })
  expect((await ui.find({ key: 'allowance' }))?.props['value']).toBe('2045')
  await ui.unmount()
})

test('踢踢跟著任務變：想、做、等你、完成、睡著', async ($, on) => {
  const { world, clock } = engine(on)
  world.week = 30
  await start($)
  const ui = await $.ui.mount({ ...band, surface: 'desktop' })
  const label = async () => (await ui.find({ key: 'toggle' }))?.props['label']
  const picture = async () => String((await ui.find({ type: 'Svg' }))?.props['source'])

  await $.turn.start({ turnId: 't1', text: '第一件事' })
  expect(await label()).toBe('想一想 · 0 token · NT$0')
  world.tools = ['mcp__x__y', 'Bash']
  await step($, world, 50_000, 't1')
  expect(await label()).toBe('跑指令 · 5.0 萬 token · NT$33.1')
  expect(await picture()).toContain('infinite')
  const typing = await picture()

  await $.turn.start({ turnId: 'a', text: '代理', agentId: 'a1' })
  expect(await label()).toBe('跑指令 · 5.0 萬 token · NT$33.1 · 1 個小幫手')
  // 有子代理時，換成帶著小幫手的那一段。
  expect(await picture()).not.toBe(typing)
  await $.turn.complete({ turnId: 'a', agentId: 'a1', answer: '', durationMs: 1, isAborted: false, reason: 'answer' })

  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  expect(await label()).toBe('等你回覆')
  await $.session.state({ status: 'busy' })
  expect(await label()).toBe('跑指令 · 5.0 萬 token · NT$33.1')

  await finish($, 't1', 1000)
  expect(await label()).toBe('完成 · 這次 5.0 萬 token · NT$33.1')
  await clock.advance(9000)
  expect(await label()).toMatch(/^5\.0 萬 token · 週用量/)
  // 閒了五分鐘就睡著，連動畫都停。
  await clock.advance(6 * 60_000)
  expect(await picture()).not.toContain('@keyframes')
  await ui.unmount()
})

test('等你的時候任務直接停掉，手要放下；出錯會難過', async ($, on) => {
  const { world } = engine(on)
  await start($)
  const ui = await $.ui.mount({ ...band, surface: 'terminal' })
  const label = async () => String((await ui.find({ key: 'toggle' }))?.props['label'])
  await $.turn.start({ turnId: 't1', text: '第一件事' })
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  expect(await label()).toBe('[°o°]! 等你回覆')
  await $.session.state({ status: 'idle' })
  expect(await label()).toStartWith('[•‿•]')
  await step($, world, 10, 't1')
  await $.turn.complete({ turnId: 't1', answer: '', durationMs: 1, isAborted: false, reason: 'error' })
  expect(await label()).toStartWith('[x_x] 沒跑完')
  await ui.unmount()
})

test('踢踢可以變成浮動小視窗；關掉就回到輸入框上方；終端機不開小視窗', async ($, on) => {
  const { world } = engine(on)
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'tab-settings' })
  world.surfaces = ['terminal']
  await ui.press({ key: 'seat-widget' })
  expect(world.panes).toEqual([])
  world.surfaces = ['desktop']
  await ui.press({ key: 'seat-widget' })
  expect(world.panes).toEqual(['tally'])

  const floating = await $.ui.mount({ ...pane({ placement: 'widget' }), requestId: 'tally', surface: 'desktop' })
  expect((await floating.find({ type: 'Svg' }))?.props['width']).toBe(128)
  await floating.unmount()
  // 展開小視窗就是整個面板。
  const expanded = await $.ui.mount({ ...pane(), requestId: 'tally', surface: 'desktop' })
  expect(await expanded.find({ key: 'tab-past' })).toBeDefined()
  await expanded.unmount()

  await ui.press({ key: 'seat-band' })
  expect(world.panes).toEqual([])
  await ui.unmount()
})

test('踢踢的大小可以調：圖和字一起變，有上下限，別的對話跟著變，下次還記得', async ($, on) => {
  const { world, clock } = engine(on, {}, { settings: { plan: 'max' } })
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  const button = await $.ui.mount({ ...band, surface: 'desktop' })
  const shown = async () => [
    (await button.find({ type: 'Svg' }))?.props['width'],
    (await button.find({ type: 'Text' }))?.props['size'],
  ]
  expect(await shown()).toEqual([40, 'caption'])
  await ui.press({ key: 'tab-settings' })
  await ui.press({ key: 'size-more' })
  await ui.press({ key: 'size-more' })
  expect(await ui.find({ type: 'Text', text: /^120%$/ })).toBeDefined()
  expect(await shown()).toEqual([48, 'footnote'])
  await ui.press({ key: 'size-200' })
  expect(await shown()).toEqual([80, 'heading'])

  for (let i = 0; i < 8; i += 1) {
    await ui.press({ key: 'size-more' })
  }

  expect(await shown()).toEqual([100, 'title'])

  for (let i = 0; i < 25; i += 1) {
    await ui.press({ key: 'size-less' })
  }

  expect(await shown()).toEqual([20, 'caption'])
  // 不出現的時候沒有大小可以調。
  await ui.press({ key: 'seat-off' })
  expect(await ui.find({ key: 'size-more' })).toBeUndefined()
  await ui.press({ key: 'seat-band' })
  await ui.press({ key: 'size-150' })

  // 浮動小視窗用同一個大小。
  const floating = await $.ui.mount({ ...pane({ placement: 'widget' }), requestId: 'tally', surface: 'desktop' })
  expect((await floating.find({ type: 'Svg' }))?.props['width']).toBe(192)
  await floating.unmount()

  // 別的對話改了設定，這裡過一下就跟上。
  world.kept['settings'] = { plan: 'max', size: 70 }
  await clock.advance(15_000)
  expect(await shown()).toEqual([28, 'caption'])
  await ui.unmount()
  await button.unmount()

  world.id = 's2'
  await start($)
  const later = await $.ui.mount({ ...band, surface: 'desktop' })
  expect((await later.find({ type: 'Svg' }))?.props['width']).toBe(28)
  await later.unmount()
})

test('打 Call TT：打開並重新整理面板，不送給 Claude；夾在別的話裡照常送出', async ($, on) => {
  const { world, clock } = engine(on, {}, FIRST)
  const sent: string[] = []
  on('prompt.submit', (_, e) => {
    sent.push(e.text)

    return { text: e.text }
  })
  await start($)

  const typed = (text: string, origin: PromptOrigin = { kind: 'composer' }) =>
    $.prompt.submit({ text, wait: false, origin })

  expect((await typed('Call TT')).drop).toBe(`踢踢 ${VERSION} 來了，面板已經更新。`)
  expect(world.panes).toEqual(['tappy-tokens'])
  // 已經開著：關掉重開，不會變成兩個。
  expect((await typed('  call tt! ')).drop).toBeDefined()
  expect(world.panes).toEqual(['tappy-tokens'])
  expect(sent).toEqual([])

  await typed('幫我查 Call TT 是什麼')
  await typed('call tts')
  await typed('Call TT', { kind: 'peer' })
  expect(sent).toEqual(['幫我查 Call TT 是什麼', 'call tts', 'Call TT'])

  // 有新版時，順便說怎麼換。
  world.release = '99.0.0'
  await clock.advance(30_000)
  expect((await typed('call tt')).drop).toMatch(/新版 99\.0\.0 可以用了/)
})

test('口令只認整句話，也只認使用者自己送出的', () => {
  for (const text of ['Call TT', 'call tt', 'CALLTT', 'call-tt', 'Ｃａｌｌ　ＴＴ', '／tt', '／ＴＴ', 'Call TT。\n']) {
    expect(isCall(text)).toBe(true)
  }

  for (const text of ['', 'call', 'tt', 'call ttt', 'please call tt', 'call tt now', '/tt 是什麼', '/ttt', '/call tt']) {
    expect(isCall(text)).toBe(false)
  }

  expect(isByPerson({ kind: 'bridge' })).toBe(true)
  expect(isByPerson({ kind: 'peer' })).toBe(false)
  expect(isByPerson({ kind: 'scheduled-trigger' })).toBe(false)
  expect(isByPerson({ kind: 'plugin', name: 'x', asUser: true })).toBe(false)
})

test('硬碟上有新版：開著的對話會提示，按一下把指令填進輸入框，不會蓋掉正在打的字', async ($, on) => {
  const { world, clock } = engine(on, {}, FIRST)
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  world.release = VERSION
  await clock.advance(45_000)
  expect(await ui.find({ key: 'renew' })).toBeUndefined()

  // 檔案可能還在寫，看到兩次一樣才算。
  world.release = '99.0.0'
  await clock.advance(15_000)
  expect(await ui.find({ key: 'renew' })).toBeUndefined()
  await clock.advance(15_000)
  expect(await ui.find({ type: 'Text', text: /踢踢有新版 99\.0\.0/ })).toBeDefined()

  await ui.press({ key: 'renew' })
  expect(world.draft).toBe('/reload-plugins')
  world.draft = '還沒打完的話'
  await ui.press({ key: 'renew' })
  expect(world.draft).toBe('還沒打完的話')
  expect(world.toasts.at(-1)).toMatch(/輸入 \/reload-plugins/)

  // 退回原本的版本，提示就收起來。
  world.release = VERSION
  await clock.advance(30_000)
  expect(await ui.find({ key: 'renew' })).toBeUndefined()
  await ui.unmount()

  // 完整數據版也按得到。
  world.kept['settings'] = { isExpert: true, hasPlan: true }
  world.id = 's2'
  await start($)
  world.release = '99.0.0'
  await clock.advance(30_000)
  const full = await $.ui.mount({ ...pane(), surface: 'desktop' })
  expect(await full.find({ key: 'renew' })).toBeDefined()
  await full.unmount()

  // 從 GitHub 裝的，看安裝紀錄指到哪一版；直接讀原資料夾的就看自己。
  const cache = 'C:\\Users\\me\\.claude\\plugins\\cache\\tappy-tokens\\tappy-tokens\\'
  const record = { plugins: { 'other@x': [{ installPath: 'C:\\Users\\me\\.claude\\plugins\\cache\\x\\other\\2.0.0' }], 'tappy-tokens@tappy-tokens': [{ installPath: `${cache}1.5.0` }] } }
  expect(folderNext(`${cache}1.4.0`, record)).toMatch(/tappy-tokens\/1\.5\.0$/)
  expect(folderNext('/home/me/tappy', record)).toBe('/home/me/tappy')
  // 兩個專案各裝一版，自己這一份還在，就沒有新版。
  const both = { plugins: { 'tappy-tokens@tappy-tokens': [{ installPath: `${cache}1.4.0` }, { installPath: `${cache}1.5.0` }] } }
  expect(folderNext(`${cache}1.5.0`, both)).toMatch(/1\.5\.0$/)
})

test('踢踢的環境可以換：飛碟、料理和辦公室，選了馬上變，會記住，別的對話也跟著換', async ($, on) => {
  const { world, clock } = engine(on, {}, FIRST)
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  const alts = async () => (await ui.findAll({ type: 'Svg' })).map(svg => svg.props['alt'])
  expect(await alts()).toContain('飛碟裡面')

  // 設定頁就看得到畫面，不用回首頁確認。
  await ui.press({ key: 'tab-settings' })
  expect(await alts()).toEqual(['飛碟裡面', '踢踢'])
  await ui.press({ key: 'place-kitchen' })
  expect(await alts()).toEqual(['廚房', '踢踢'])
  await ui.press({ key: 'place-office' })
  expect(await alts()).toEqual(['辦公室的工作台', '踢踢'])
  expect(world.kept['settings']).toMatchObject({ scene: 'office', place: 'office' })
  await ui.press({ key: 'tab-now' })
  expect(await alts()).toContain('辦公室的工作台')

  // 別的對話改回飛碟。
  world.kept['settings'] = { ...(world.kept['settings'] as object), scene: 'saucer', place: 'saucer' }
  await clock.advance(15_000)
  expect(await alts()).toContain('飛碟裡面')
  await ui.unmount()

  // 終端機畫不出圖，就不用選。
  const text = await $.ui.mount({ ...pane(), surface: 'terminal' })
  await text.press({ key: 'tab-settings' })
  expect(await text.find({ key: 'place-office' })).toBeUndefined()
  await text.unmount()
})

test('不同版本的對話共用設定：選了新環境，舊版也畫得出來；不認得的設定不會讓面板空白', async ($, on) => {
  const { world, clock } = engine(on, {}, { settings: { hasPlan: true, plan: 'max', place: 'kitchen' } })
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  const alts = async () => (await ui.findAll({ type: 'Svg' })).map(svg => svg.props['alt'])
  // 1.6.0 直接把料理存進 place，1.5.0 讀到就空白：一載入就改寫成 1.5.0 認得的，自己照樣是料理。
  expect(await alts()).toContain('廚房')
  expect(world.kept['settings']).toMatchObject({ scene: 'kitchen', place: 'saucer', plan: 'max' })

  // 以後的版本存了這裡不認得的東西：照樣畫得出來，也不會把人家存的弄丟。
  world.kept['settings'] = { ...(world.kept['settings'] as object), scene: 'moon', seat: 'sky', size: 'huge', lang: 'fr', pet: 'cat' }
  await clock.advance(15_000)
  expect((await alts()).length).toBeGreaterThan(1)
  await ui.press({ key: 'tab-settings' })
  await ui.press({ key: 'place-kitchen' })
  expect(world.kept['settings']).toMatchObject({ scene: 'kitchen', place: 'saucer', seat: 'band', lang: 'zh', pet: 'cat' })

  // 舊版的對話改了環境（它只會寫 place），這裡要跟上。
  world.kept['settings'] = { hasPlan: true, plan: 'max', place: 'office' }
  await clock.advance(15_000)
  await ui.press({ key: 'tab-now' })
  expect(await alts()).toContain('辦公室的工作台')
  await ui.unmount()
})

test('換成新版時：事情做到一半的狀態接得下去，並記下這個對話跑的是哪一版', async ($, on) => {
  const { world, clock } = engine(on, {}, FIRST)
  await start($)
  await clock.advance(100)
  const mark = `${HOME}/tappy-tokens/open/s1.json`
  expect(JSON.parse(world.files[mark] ?? '{}')).toMatchObject({ version: VERSION })

  await $.turn.start({ turnId: 't1', text: '做一件事' })
  // 重新載入會再跑一次 session.start；事情還沒做完，就不能變回待命。
  await start($)
  const button = await $.ui.mount({ plugin: 'tappy-tokens', component: 'AbovePrompt', surface: 'desktop', props: { hasSurvey: false } } as never)
  expect(await button.find({ type: 'Text', text: /想一想/ })).toBeDefined()
  await $.turn.complete({ turnId: 't1', answer: '', durationMs: 1000, isAborted: false, reason: 'answer' })
  await clock.advance(9_000)
  await start($)
  expect(await button.find({ type: 'Text', text: /想一想/ })).toBeUndefined()
  await button.unmount()
})

test('面板畫不出來時說明原因，不留一片空白；別的版本留的紙條看不懂就跳過', async ($, on) => {
  const { world, clock } = engine(on, {}, FIRST)
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  world.files = { ...world.files, ...slip('s8', 'dance' as MoodKind, START) }
  await clock.advance(5_000)
  expect(await ui.find({ type: 'Text', text: /s8 的事/ })).toBeUndefined()
  expect(await ui.find({ key: 'reload' })).toBeUndefined()

  // 紙條裡的用量壞了，算不出來。
  world.files = { ...world.files, ...slip('s9', 'work', START, { task: { startedAt: START } }) }
  await clock.advance(5_000)
  await ui.press({ key: 'reload' })
  expect(world.draft).toBe('/reload-plugins')
  await ui.unmount()
})

test('每種狀態播對的那一段，而且圖都在 app 收得下的大小內', () => {
  const kinds: MoodKind[] = ['idle', 'think', 'work', 'wait', 'done', 'oops', 'sleep']
  const base = { note: '', helpers: 0, left: 0.5 }
  expect(filmOf({ ...base, kind: 'work', note: '看網頁' })).toBe('read')
  expect(filmOf({ ...base, kind: 'work', note: '寫檔案' })).toBe('write')
  expect(filmOf({ ...base, kind: 'work', note: '跑指令' })).toBe('type')
  expect(filmOf({ ...base, kind: 'think', helpers: 2 })).toBe('team')
  expect(filmOf({ ...base, kind: 'wait', helpers: 2 })).toBe('wait')
  expect(filmOf({ ...base, kind: 'idle', left: 0.1 })).toBe('tired')
  expect(filmOf({ ...base, kind: 'idle', left: undefined })).toBe('idle')

  for (const kind of kinds) {
    for (const note of ['', '讀資料', '寫檔案', '跑指令']) {
      for (const helpers of [0, 1]) {
        for (const left of [undefined, 0.05, 1]) {
          for (const size of [36, 128]) {
            const art = robot({ kind, note, helpers, left, tone: '#46e08a' }, size)
            // 超過 131072 個字，app 就只會顯示替代文字。
            expect(art.length).toBeLessThan(131_072)
            // 圖片編碼是亂碼，剛好湊出 NaN 不算。
            expect(/NaN|undefined|data:image\/svg/.test(art.replace(/base64,[^"]+/, ''))).toBe(false)
          }
        }
      }
    }
  }
})

const LIVE = `${HOME}/tappy-tokens/live`

const slip = (id: string, kind: MoodKind, at: number, more: object = {}) =>
  ({ [`${LIVE}/${id}.json`]: JSON.stringify({
    id, title: `${id} 的事`, folder: 'blog', kind, note: kind === 'work' ? '寫檔案' : '', helpers: 0, at,
    task: storedTask(`${id} 的事`, START - 60_000, 1), ...more,
  }) })

test('一隻看全部：把自己的狀態告訴別的對話，閒下來或關掉就收回', async ($, on) => {
  const { world, clock } = engine(on, {}, FIRST)
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  await start($)
  const mine = () => JSON.parse(world.files[`${LIVE}/s1.json`] ?? 'null')
  expect(mine()).toBeNull()

  await $.turn.start({ turnId: 't1', text: '改標題' })
  expect(mine()).toMatchObject({ title: '改標題', kind: 'think', folder: 'rx' })
  world.tools = ['Edit']
  await step($, world, 50_000, 't1')
  expect(mine()).toMatchObject({ kind: 'work', note: '寫檔案' })
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  expect(mine()).toMatchObject({ kind: 'wait' })

  // 等很久也要一直報平安，別的對話才不會以為它關掉了。
  await clock.advance(10 * 60_000)
  expect(START + 10 * 60_000 - mine().at).toBeLessThan(80_000)

  await $.session.state({ status: 'busy' })
  await finish($, 't1', 1000)
  expect(mine()).toMatchObject({ kind: 'done' })
  await $.session.end({ reason: 'other', sessionId: 's1', resume: { id: 's1' } })
  expect(mine()).toBeNull()
})

test('一隻看全部：這裡沒事時替別的對話舉手；過期的不算，太舊的清掉', async ($, on) => {
  const { world, clock } = engine(on, {
    ...slip('a', 'work', START), ...slip('b', 'wait', START), ...slip('c', 'work', START - 200_000),
    ...slip('d', 'done', START - 2 * 3_600_000), [`${LIVE}/壞掉.json`]: '{',
  }, FIRST)
  await start($)
  const button = await $.ui.mount({ ...band, surface: 'desktop' })
  const label = async () => String((await button.find({ key: 'toggle' }))?.props['label'])
  await clock.advance(5000)
  expect(await label()).toBe('「b 的事」在等你')
  expect(world.files[`${LIVE}/d.json`]).toBeUndefined()
  expect(world.files[`${LIVE}/c.json`]).toBeDefined()

  // 自己在忙時，只在後面補一句。
  await $.turn.start({ turnId: 't1', text: '第一件事' })
  expect(await label()).toBe('想一想 · 0 token · NT$0 · 另外 1 個在等你')
  await button.unmount()

  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  const rows = (await ui.findAll({ type: 'Button' })).map(one => String(one.props['label'])).filter(one => one.endsWith('的事'))
  expect(rows.slice(-2)).toEqual(['b 的事', 'a 的事'])
  expect(await ui.find({ type: 'Text', text: /^正在寫檔案 · blog$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^1 個在等你$/ })).toBeDefined()

  // 處理完了，下一次看就更新。
  Object.assign(world.files, slip('b', 'done', START + 5000))
  world.mtimeMs += 1
  await clock.advance(5000)
  expect(await ui.find({ type: 'Text', text: /^做完了 · blog$/ })).toBeDefined()
  await ui.unmount()
})

test('平常的版本看得到 token：首頁、這個對話、本週，四種介面都畫得出來；可以切到完整數據再切回來', async ($, on) => {
  const { world, clock } = engine(on, {}, FIRST)
  world.week = 7
  await start($)
  await ask($, world, '第一件事', 5_000_000, 't1')

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...pane(), surface })
    await ui.press({ key: 'tab-now' })
    expect(await ui.find({ type: 'Text', text: /^收工了/ })).toBeDefined()
    // 這件事、整個對話、今天。
    expect(await ui.findAll({ type: 'Text', text: /^500 萬$/ })).toHaveLength(3)
    expect(await ui.find({ type: 'Text', text: /^token · NT\$37\.2$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^還剩 93%$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^很夠用，放心用。今天 11:00 會補滿。$/ })).toBeDefined()

    await ui.press({ key: 'details' })
    expect(await ui.find({ type: 'Text', text: /^500 萬 token$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^佔一週額度 2\.4% · NT\$37\.2 · 約 0\.7 杯大冰美$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^裝了 20\.0 萬，上限 100 萬 token$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^寫回答$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^1 步 · 佔這件事 100%$/ })).toBeDefined()

    await ui.press({ key: 'tab-past' })
    expect(await ui.find({ type: 'Text', text: /夠用 · 用掉 2\.4%/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^帳號已用 7%，這台電腦記到約 2\.4%$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^差的約 4\.6% 是其他裝置/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /單價表|快取/ })).toBeUndefined()
    await ui.press({ key: 'past-s1' })
    expect(await ui.find({ key: 'back' })).toBeDefined()
    await ui.press({ key: 'back' })
    await ui.press({ key: 'tab-settings' })
    await ui.press({ key: 'mode' })
    expect(await ui.find({ type: 'Text', text: /1 次任務 · 500 萬 token/ })).toBeDefined()
    await ui.press({ key: 'mode' })
    await ui.unmount()
  }

  // 動畫只在剛打開時播；工作台要一直動。
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  const art = async () => (await ui.findAll({ type: 'Svg' })).map(svg => String(svg.props['source']))
  await ui.press({ key: 'tab-now' })
  expect((await art()).filter(one => one.includes('animation:n ') || one.includes('animation:u0'))).toHaveLength(2)
  const drawn = await art()
  await clock.advance(4000)
  await $.turn.start({ turnId: 't2', text: '第二件事' })
  // 播完以後內容沒變的圖要一模一樣：app 看到圖變了會整張重載，正在往下滑的人就被拉回上面。
  expect((await art()).filter(one => one.includes('animation:n ') || one.includes('animation:u0'))).toEqual(
    drawn.filter(one => one.includes('animation:n ') || one.includes('animation:u0')),
  )
  expect((await art()).some(one => one.includes('animation:f 2400ms'))).toBe(true)
  // 內容變了就直接換成靜止的，不重播。
  world.week = 9
  await ask($, world, '第三件事', 5_000_000, 't3')
  expect((await art()).filter(one => one.includes('animation:n '))).toHaveLength(0)
  await ui.unmount()
})

const opened = async ($: Engine, tab: 'talk' | 'past') => {
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: `tab-${tab}` })

  return ui
}

test('往下滑不會被拉回去：每張圖外面都有撐住高度的框', async ($, on) => {
  const { world } = engine(on, {}, { settings: { plan: 'ultra' } })
  world.week = 10
  await start($)
  await ask($, world, '第一件事', 500_000, 't1')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  const stage = async () => (await ui.findAll({ type: 'Svg' })).filter(svg => String(svg.props['source']).includes('height="250"')).map(svg => [svg.props['source'], svg.props['alt']])

  // app 更新時會把圖抽走再放回，抽走的瞬間要有框撐住，不然上面的內容變矮、捲動位置就一路滑回頂端。
  const isFramed = async () => {
    const pictures = await ui.findAll({ type: 'Svg' })
    const boxes = await ui.findAll({ type: 'Box' })
    const frames = boxes.filter(box => Number(box.props['minHeight']) > 0)
    // 疊在上面的那張不佔位置，底下那張的框就夠了。
    const layers = boxes.filter(box => box.props['position'] === 'absolute')
    expect(pictures.length).toBeGreaterThan(0)
    expect(frames.length + layers.length).toBe(pictures.length)
  }

  for (const tab of ['now', 'talk', 'past'] as const) {
    await ui.press({ key: `tab-${tab}` })
    await isFramed()
  }

  await ui.press({ key: 'tab-settings' })
  await ui.press({ key: 'mode' })

  for (const tab of ['now', 'past'] as const) {
    await ui.press({ key: `tab-${tab}` })
    await isFramed()
  }

  await ui.press({ key: 'mode' })

  // 換一個動作，駕駛艙和踢踢的圖和替代文字都不變，app 才會沿用同一張。
  await ui.press({ key: 'tab-now' })
  await $.turn.start({ turnId: 't2', text: '第二件事' })
  world.tools = ['Bash']
  await step($, world, 1000, 't2')
  const before = await stage()
  world.tools = ['Write']
  await step($, world, 1000, 't2')
  const after = await stage()
  expect(before).toHaveLength(2)
  expect(after).toEqual(before)
  await ui.unmount()
})

const savedStages = (world: World) =>
  JSON.parse(world.files[SAVED] ?? '{}').tasks.map((task: { stages: { name: string; steps: number; spend: { output: { tokens: number } } }[] }) =>
    task.stages.map(one => [one.name, one.steps, one.spend.output.tokens]))

test('照 Claude 的步驟清單切階段：列清單前的併成一段，子代理算在派它的階段，下一件事重新算', async ($, on) => {
  const { world } = engine(on, {}, FIRST)
  await start($)
  await $.turn.start({ turnId: 't1', text: '做一個網站' })
  world.tools = ['Read']
  await step($, world, 100, 't1')
  world.tools = ['Bash']
  await step($, world, 200, 't1')
  world.plan = { items: [{ content: '畫版面', status: 'in_progress' }, { content: '寫程式', status: 'pending' }, { content: '測試', status: 'pending' }] }
  await step($, world, 1000, 't1')
  world.plan = undefined
  await step($, world, 500, 't1')
  world.plan = { advance: true }
  await step($, world, 3000, 't1')
  world.plan = undefined
  await $.turn.start({ turnId: 'a', text: '代理', agentId: 'a1' })
  world.plan = { done: [2], start: 3 }
  await step($, world, 400, 't1')
  world.plan = undefined
  // 代理是在「寫程式」時派的，之後才花的也算那一段。
  await step($, world, 7000, 'a', 'a1')

  const ui = await opened($, 'talk')
  const names = async () => (await ui.findAll({ type: 'Text' })).map(one => one.text)
  expect(await names()).toContain('進行中 · 1 步 · 佔這件事 3.3%')
  expect((await names()).filter(one => /^(開始前的了解|畫版面|寫程式|測試)$/.test(one))).toEqual(['開始前的了解', '畫版面', '寫程式', '測試'])
  expect(await names()).toContain('其中小幫手用了 7,000 token。')
  expect((await names()).some(one => one.startsWith('接下來'))).toBe(false)
  await ui.press({ key: 'tab-now' })
  expect(await names()).toContain('第 3／3 階段：測試')

  world.tools = []
  await finish($, 't1', 1000)
  expect(savedStages(world)).toEqual([[['開始前的了解', 2, 300], ['畫版面', 2, 1500], ['寫程式', 1, 10_000], ['測試', 1, 400]]])

  // 沒有列清單的，照它在做的事分。
  await $.turn.start({ turnId: 't2', text: '改一個字' })
  world.tools = ['Edit']
  await step($, world, 10, 't2')
  world.tools = []
  await step($, world, 20, 't2')
  await finish($, 't2', 1000)
  expect(savedStages(world)[1]).toEqual([['寫檔案', 1, 10], ['寫回答', 1, 20]])
  await ui.unmount()
})

test('舊的任務沒有階段，會從對話紀錄補上；同一則回應的工具散在好幾行也讀得到', async ($, on) => {
  const say = (id: string, minute: number, tool?: object) =>
    row('assistant', minute, {
      id, model: 'claude-opus-5-6', usage: { output_tokens: 1000 },
      content: tool ? [{ type: 'tool_use', id: `${id}-${JSON.stringify(tool).length}`, ...tool }] : [],
    })
  const log =
    row('user', 1, { content: '以前的事' }, { turnOrigin: 'human' }) +
    say('m1', 2, { name: 'Read', input: {} }) +
    say('m2', 3, { name: 'TodoWrite', input: { todos: [{ content: '查資料', status: 'completed' }, { content: '寫報告', status: 'in_progress' }] } }) +
    say('m2', 3, { name: 'Bash', input: {} }) +
    say('m3', 4)
  const old = { ...storedTask('以前的事', START - 599_000, 0), id: 'turn-1' }
  const { world, clock } = engine(on, {
    [LOG]: log,
    [SAVED]: JSON.stringify({ version: 1, id: 's1', folder: 'rx', note: '', tasks: [old] }),
    [`${HOME}/tappy-tokens/o1.json`]: JSON.stringify({ version: 1, id: 'o1', folder: 'rx', note: '', tasks: [old, storedTask('紀錄不見了', START - 1000, 1)] }),
    [`${HOME}/projects/D--other/o1.jsonl`]: log,
  }, FIRST)
  await start($)
  await clock.advance(2000)
  expect(savedStages(world)).toEqual([[['開始前的了解', 1, 1000], ['寫報告', 2, 2000]]])

  // 別的對話等點進去看才補，補好存回去。
  const ui = await opened($, 'past')
  await ui.press({ key: 'past-o1' })
  expect(await ui.find({ type: 'Text', text: /^對話紀錄已經不在，分不出階段。$/ })).toBeDefined()
  await ui.press({ key: 'task-turn-1' })
  expect(await ui.find({ type: 'Text', text: /^寫報告$/ })).toBeDefined()
  expect(JSON.parse(world.files[`${HOME}/tappy-tokens/o1.json`] ?? '').tasks[0].stages).toHaveLength(2)
  await ui.unmount()
})

const usedTask = (title: string, startedAt: number, output: number, read = 0) => ({
  ...storedTask(title, startedAt, 0),
  main: { 'claude-opus-5-6': {
    output: { tokens: output, usd: output * 0.00002 }, write: { tokens: 0, usd: 0 },
    read: { tokens: read, usd: read * 0.0000002 }, input: { tokens: 0, usd: 0 },
  } },
})

test('本週：從額度重置算起，列出每個對話，加起來等於總數；同名排程併成一列', async ($, on) => {
  const day = 86_400_000
  const { world } = engine(on, {
    ...storedFile('a', [usedTask('上週的事', START - 8 * day, 900_000), usedTask('寫文案', START - 2 * day, 20_000, 280_000)]),
    ...storedFile('b', [usedTask('排程：日報', START - 3 * day, 30_000)]),
    ...storedFile('c', [usedTask('排程：日報', START - day, 70_000)]),
    ...storedFile('d', [usedTask('小事', START - 1000, 100_000)]),
  }, { settings: { sort: 'cost' } })
  world.week = 10
  await start($)
  const ui = await opened($, 'past')
  expect(await ui.find({ type: 'Text', text: /^50\.0 萬 token$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^新內容 22\.0 萬$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^重讀前文 28\.0 萬$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^3 個對話 · / })).toBeDefined()
  const titles = async () =>
    (await ui.findAll({ type: 'Button' })).map(button => String(button.props['label'])).filter(label => label.endsWith('›'))
  // 對話的標題是它的第一件事，用量只算本週的。
  expect(await titles()).toEqual(['上週的事 ›', '排程：日報 ›', '小事 ›'])
  expect(await ui.find({ type: 'Text', text: /^佔本週 60% · / })).toBeDefined()
  expect(await ui.findAll({ type: 'Text', text: /^佔本週 20% · / })).toHaveLength(2)
  await ui.press({ key: 'sort-recent' })
  expect(await titles()).toEqual(['小事 ›', '排程：日報 ›', '上週的事 ›'])
  await ui.unmount()
})

test('對話用側邊欄的名稱；帳號百分比證明額度估太低時自動校正，下次還記得', async ($, on) => {
  const day = 86_400_000
  const name = JSON.stringify({ type: 'custom-title', customTitle: '官網改版', sessionId: 'a' })
  // 2,000 萬輸出 token × US$20／百萬 ＝ US$400，活動期間算一半是 200；帳號只用 8%。
  const { world } = engine(on, {
    ...storedFile('a', [usedTask('幫我看看這個', START - 2 * day, 20_000_000)]),
    [`${HOME}/projects/D--web/a.jsonl`]: `{"type":"user"}\n${name}\n`,
  }, { settings: { sort: 'cost', plan: 'ultra' } })
  world.week = 8
  await start($)
  const ui = await opened($, 'past')
  expect((await ui.find({ key: 'past-a' }))?.props['label']).toBe('官網改版 ›')
  expect(await ui.find({ type: 'Text', text: /^帳號已用 8%，幾乎都是這台電腦用的$/ })).toBeDefined()
  await ui.press({ key: 'tab-settings' })
  expect(await ui.find({ type: 'Text', text: /照你帳號的實際用量校正/ })).toBeDefined()
  await ui.unmount()
})

test('第一次打開先問方案；用 API 付費的沒有週額度，也不提醒', async ($, on) => {
  const { world } = engine(on, {}, FIRST)
  await start($)
  await ask($, world, '第一件事', 10_000_000, 't1')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'tab-now' })
  const asking = () => ui.find({ type: 'Text', text: /^先選你的 Claude 方案$/ })
  expect(await asking()).toBeDefined()
  // 改別的設定不算選過方案。
  await ui.press({ key: 'tab-settings' })
  await ui.press({ key: 'currency-usd' })
  await ui.press({ key: 'tab-now' })
  expect(await asking()).toBeDefined()

  world.toasts.length = 0
  await ui.press({ key: 'plan-api' })
  expect(await asking()).toBeUndefined()
  // 1,000 萬輸出 token × US$20／百萬。
  // 這件事、整個對話、今天。
  expect(await ui.findAll({ type: 'Text', text: /^token · US\$200/ })).toHaveLength(3)
  await ui.press({ key: 'tab-talk' })
  expect(await ui.find({ type: 'Text', text: /佔一週額度/ })).toBeUndefined()
  await ask($, world, '第二件事', 10_000_000, 't2')
  expect(world.toasts).toHaveLength(0)

  // 換回訂閱，金額也換回照週費分攤。
  await ui.press({ key: 'tab-settings' })
  await ui.press({ key: 'plan-pro' })
  await ui.press({ key: 'tab-talk' })
  expect(await ui.find({ type: 'Text', text: /^佔一週額度/ })).toBeDefined()
  await ui.unmount()
})

test('Mac 和 Linux 的路徑：存檔、專案名稱、側邊欄名稱、舊對話都找得到', async ($, on) => {
  const home = '/Users/me/.claude'
  const name = JSON.stringify({ type: 'custom-title', customTitle: '官網改版', sessionId: 'old' })
  const { world } = engine(on, {
    [`${home}/tappy-tokens/old.json`]: JSON.stringify({
      version: 1, id: 'old', folder: 'web', note: '', tasks: [usedTask('幫我看看這個', START - 86_400_000, 200_000)],
    }),
    [`${home}/projects/-Users-me-web/old.jsonl`]: `{"type":"user"}\n${name}\n`,
  }, { settings: { sort: 'cost', plan: 'pro' } })
  world.log = `${home}/projects/-Users-me-work-rx/s1.jsonl`
  world.cwd = '/Users/me/work/rx'
  world.week = 3
  await $.session.start({ cwd: world.cwd, surface: 'desktop', isInteractive: true })
  await ask($, world, '第一件事', 100_000, 't1')
  const ui = await opened($, 'past')
  expect((await ui.find({ key: 'past-old' }))?.props['label']).toBe('官網改版 ›')
  expect(JSON.parse(world.files[`${home}/tappy-tokens/s1.json`] ?? '{}').folder).toBe('rx')
  expect(Object.keys(world.files).filter(path => path.includes('\\'))).toEqual([])
  await ui.unmount()
})

test('翻到上週：只算那一週，跟再前一週比；看完對話按返回還在上週', async ($, on) => {
  const day = 86_400_000
  // 重置在 START 一小時後，所以這週從 6 天又 23 小時前開始。
  const { world } = engine(on, {
    ...storedFile('a', [usedTask('兩週前的事', START - 15 * day, 100_000), usedTask('上週的事', START - 9 * day, 200_000)]),
    ...storedFile('b', [usedTask('上週的大事', START - 8 * day, 600_000), usedTask('這週的事', START - day, 50_000)]),
  }, { settings: { sort: 'cost' } })
  world.week = 10
  await start($)
  const ui = await opened($, 'past')
  const has = (text: RegExp) => ui.find({ type: 'Text', text })
  expect(await has(/^5\.0 萬 token$/)).toBeDefined()
  expect(await has(/^帳號已用 10%/)).toBeDefined()

  await ui.press({ key: 'week-1' })
  expect(await has(/^80\.0 萬 token$/)).toBeDefined()
  expect(await has(/^12\/11 11:00 到 12\/18 11:00，所有對話$/)).toBeDefined()
  expect(await has(/^是前一週的 8\.0 倍$/)).toBeDefined()
  expect(await has(/^佔那週 75% · /)).toBeDefined()
  // 帳號的百分比只有這一週的，不能拿來配上週。
  expect(await has(/^帳號已用/)).toBeUndefined()
  // 12/11 到 12/18，頭尾那兩天各算一部分；標出用最多的那天。
  const chart = (await ui.findAll({ type: 'Svg' })).map(svg => String(svg.props['source'])).find(one => one.includes('>12/11<')) ?? ''
  expect(chart.match(/class="g"/g)).toHaveLength(8)
  expect(chart.match(/url\(#y\)/g)).toHaveLength(1)
  expect(chart).not.toContain('今天')

  await ui.press({ key: 'past-b' })
  await ui.press({ key: 'back' })
  expect(await has(/^80\.0 萬 token$/)).toBeDefined()
  await ui.press({ key: 'week-3' })
  // 再前一週超過 30 天，沒有紀錄，就不比。
  expect(await has(/前一週/)).toBeUndefined()
  expect(await has(/^這一週沒有紀錄。$/)).toBeDefined()
  await ui.press({ key: 'tab-now' })
  await ui.press({ key: 'tab-past' })
  expect(await has(/^5\.0 萬 token$/)).toBeDefined()
  await ui.unmount()
})

test('跟前一週比的說法', () => {
  expect([compared(100, undefined, false), compared(100, 0, false), compared(102, 100, false), compared(60, 100, false), compared(150, 100, true), compared(1500, 100, true)]).toEqual([
    undefined, undefined, '跟上週這個時候差不多', '比上週這個時候少 40%', '比前一週多 50%', '是前一週的 15 倍',
  ])
})

test('一件事每多用掉一週額度的 5% 提醒一次；小幫手用的算在派它的那件事；可以關掉', async ($, on) => {
  // 活動期間算一半：1000 萬輸出是 US$200，等於 2045 的 4.9%。
  const { world } = engine(on, {}, FIRST)
  await start($)
  await $.turn.start({ turnId: 't1', text: '大工程' })
  await step($, world, 10_000_000, 't1')
  expect(world.toasts).toEqual([])
  await step($, world, 1_000_000, 't1')
  expect(world.toasts).toHaveLength(1)
  expect(world.toasts[0]).toMatch(/^「大工程」已經用掉一週額度的 5\.4%（1,100 萬 token，NT\$81\.9）。方向不對的話，現在停最省。$/)
  expect(world.notices).toEqual([{ text: world.toasts[0], untilBack: true }])
  // 還在同一段裡，不重複說。
  await step($, world, 1_000_000, 't1')
  expect(world.toasts).toHaveLength(1)

  const band1 = await $.ui.mount({ ...band, surface: 'desktop' })
  expect(String((await band1.find({ key: 'toggle' }))?.props['label'])).toMatch(/ · 用掉一週的 5\.9%$/)
  await band1.unmount()

  // 小幫手在下一件事開始後才跑完，還是算在原本那件事。
  await $.turn.start({ turnId: 'a1', text: '', agentId: 'helper' })
  await finish($, 't1', 1000)
  await $.turn.start({ turnId: 't2', text: '小事' })
  await step($, world, 20_000_000, 'a1', 'helper')
  expect(world.toasts).toHaveLength(2)
  expect(world.toasts[1]).toMatch(/^「大工程」已經用掉一週額度的 16%.*其中 63% 是小幫手用的。/)

  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  await ui.press({ key: 'tab-settings' })
  await ui.press({ key: 'alarm-off' })
  await step($, world, 50_000_000, 't2')
  expect(world.toasts).toHaveLength(2)
  await ui.press({ key: 'alarm-2' })
  await step($, world, 5_000_000, 't2')
  expect(world.toasts).toHaveLength(3)
  await ui.unmount()
})

test('對話太長：做完事提醒一次，按一下就整理；在跑的時候不給按', async ($, on) => {
  const { world } = engine(on, {}, FIRST)
  await start($)
  await ask($, world, '第一件事', 1000, 't1')
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  // 20 萬還不算長。
  expect(await ui.find({ key: 'tidy' })).toBeUndefined()
  expect(world.toasts).toEqual([])

  world.tokens = 620_000
  await $.turn.start({ turnId: 't2', text: '第二件事' })
  await step($, world, 1000, 't2')
  expect(await ui.find({ key: 'tidy' })).toBeUndefined()
  await finish($, 't2', 1000)
  expect(world.toasts).toHaveLength(1)
  expect(world.toasts[0]).toMatch(/^這個對話裝了 62\.0 萬 token/)
  // 沒有再長一級，就不重複說。
  await ask($, world, '第三件事', 1000, 't3')
  expect(world.toasts).toHaveLength(1)

  await ui.press({ key: 'tab-now' })
  world.compact = () => $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: '前文', toolUses: [], toolResults: [] }] })
  world.compacted = { messages: [{ role: 'user', text: '摘要', toolUses: [], toolResults: [] }], tokensBefore: 620_000, tokensAfter: 40_000 }
  await ui.press({ key: 'tidy' })
  expect(world.toasts.at(-1)).toBe('整理好了：62.0 萬 → 4.0 萬 token，之後每一步少重讀 94%。')
  world.compacted = { skip: '對話太短' }
  await ui.press({ key: 'tidy' })
  expect(world.toasts.at(-1)).toBe('這次沒有整理：對話太短')
  world.compacted = undefined
  await ui.press({ key: 'tidy' })
  expect(world.toasts.at(-1)).toMatch(/^(整理不了|這次沒有整理)，可以在對話裡輸入 \/compact 再試/)
  // 不管成不成功，按鈕都要回來。
  expect(await ui.find({ key: 'tidy' })).toBeDefined()
  await ui.press({ key: 'tab-talk' })
  expect(await ui.find({ key: 'tidy' })).toBeDefined()
  await ui.unmount()
})

test('首頁的圖都在 app 收得下的大小內', () => {
  const rooms = [saucer(), kitchen(), ...(['day', 'dusk', 'night'] as const).map(office)]
  // 後面的房間完全不動：動了整張就要重畫，很耗電，看久了也會暈。
  for (const art of rooms) expect(/animation|@keyframes|<animate/.test(art.replace(/base64,[^"]+/g, ''))).toBe(false)

  for (const scene of ['busy', 'wait', 'cheer', 'calm', 'nap'] as const) {
    for (const art of [...rooms, pilot(scene), cook(scene), typist(scene)]) {
      const words = art.replace(/base64,[^"]+/g, '')
      expect(art.length).toBeLessThan(131_072)
      expect(/NaN|undefined/.test(words)).toBe(false)
      // 螢幕和畫面上只用符號，不放文字。
      expect(words).not.toContain('<text')
      // 每個用到的動畫都要有定義，不然畫面會停著不動。
      const named = [...words.matchAll(/animation:(\w+) /g)].map(found => found[1])
      expect(named.filter(name => !words.includes(`@keyframes ${name}{`))).toEqual([])
      // 只准一格一格換；連續的動畫會讓整張圖一秒重畫 60 次。
      expect([...words.matchAll(/animation:[^;}]+/g)].filter(found => !found[0].includes('step-end'))).toEqual([])
    }
  }

  const drawn = [fuelGauge(0.05, true), coffeeCups(0, true), coffeeCups(2.4, true), coffeeCups(30, false), dayBars([0, 4000, 12_345_678, 250_000_000].map(tokens => ({ at: START, tokens })), true), stageDot(3, true)]
  // 文字裡有 < 或 & 沒處理的話，整張圖會畫不出來。
  const words = drawn.flatMap(one => [...one.matchAll(/<text[^>]*>([^]*?)<\/text>/g)].map(found => found[1] ?? ''))
  expect(words.filter(word => /[<&]/.test(word))).toEqual([])
  expect(drawn.some(one => /NaN|undefined/.test(one.replace(/base64,[^"]+/g, '')))).toBe(false)
  expect(['think', 'wait', 'done', 'sleep', 'oops'].map(kind => sceneOf(kind as MoodKind))).toEqual(['busy', 'wait', 'cheer', 'nap', 'calm'])
})

test('以前沒補算完的對話：打開面板會自動補齊，記過的錢不會不見，也不會重複算', async ($, on) => {
  const reply = (id: string, minute: number, output: number) =>
    row('assistant', minute, { id, model: 'claude-opus-5-6', content: [], usage: { output_tokens: output } })
  const asked = (title: string, minute: number) => row('user', minute, { content: title }, { turnOrigin: 'human' })
  const at = (minute: number) => Date.parse(JSON.parse(asked('', minute)).timestamp)
  const later = { ...usedTask('後來的事', at(8), 30_000), other: 0.5 }
  const { world, clock } = engine(on, {
    [`${HOME}/tappy-tokens/big.json`]: JSON.stringify({
      version: 1, id: 'big', folder: 'big', note: '這個對話的紀錄太大', tasks: [later],
    }),
    [`${HOME}/projects/D--big/big.jsonl`]:
      asked('最早的事', 1) + reply('b1', 2, 200_000) + asked('後來的事', 8) + reply('b2', 9, 30_000),
    [`${HOME}/projects/D--big/big/subagents/agent-1.jsonl`]:
      row('user', 2, { content: '派工' }) + reply('b3', 3, 600_000),
    // 沒記過的不會自動補，要使用者自己按。
    [`${HOME}/projects/D--big/new.jsonl`]: asked('沒記過的事', 1) + reply('n1', 2, 1000),
  }, { settings: { sort: 'cost' } })
  await start($)
  await $.command.run({
    command: 'tappy-tokens', args: '', origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  await clock.advance(100)
  const saved = JSON.parse(world.files[`${HOME}/tappy-tokens/big.json`] ?? '{}')
  expect(saved.note).toBe('')
  expect(saved.tasks.map((task: { title: string }) => task.title)).toEqual(['最早的事', '後來的事'])
  expect(saved.tasks[1].other).toBe(0.5)
  expect(world.files[`${HOME}/tappy-tokens/new.json`]).toBeUndefined()

  const ui = await opened($, 'past')
  expect(await ui.find({ type: 'Text', text: /^83\.0 萬 token$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^派出去的小幫手$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /小幫手用 Sonnet/ })).toBeDefined()
  await ui.unmount()
})

test('小幫手換 Sonnet 的建議：省得到才說', () => {
  const total = { usd: 10, share: 0.1, tokens: 1e6, fresh: 1e5 }
  const week = { weeksAgo: 0, until: 0, days: [], since: 0, isSinceReset: true, total, rows: [], typical: 0 }
  const helpers = (share: number) => ({ tokens: 1, share, usd: 1 })
  expect(helperTip({ ...week, helpers: helpers(0.06), saving: 0.03 })).toContain('少用約 30%')
  expect(helperTip({ ...week, helpers: helpers(0.06), saving: 0 })).toBeUndefined()
  expect(helperTip({ ...week, helpers: helpers(0.01), saving: 0.005 })).toBeUndefined()
})

test('用一般人的話說額度和花費', () => {
  const day = 86_400_000
  const week = (percentUsed: number, days: number) => ({ percentUsed, resetsAt: new Date(START + days * day).toISOString() })
  // 2026/12/25 是週五。
  expect(fuelWords(week(6, 2), START)).toBe('很夠用，放心用。週日 10:00 會補滿。')
  expect(fuelWords(week(80, 3.5), START)).toBe('照這個速度，明天 07:00 就會用完，先挑重要的做。')
  expect(fuelWords(week(100, 1), START)).toBe('這週的額度用完了，明天 10:00 會補滿。')
  expect([0, 0.05, 0.62, 12.4].map(inCoffee)).toEqual(['還沒花到', '不到一口大冰美', '約 0.6 杯大冰美', '約 12 杯大冰美'])
  expect(tipOf(week(85, 1))).toMatch(/快見底/)
  expect(tipOf(week(10, 1))).toBeUndefined()
})

test('用工具名稱說出在做什麼', () => {
  expect([['Read'], ['Edit'], ['PowerShell'], ['WebSearch'], ['mcp__Claude_Browser__navigate'], ['Agent'], ['mcp__notion__fetch'], []].map(noteOf)).toEqual([
    '讀資料', '寫檔案', '跑指令', '查資料', '看網頁', '派小幫手', '用工具', '用工具',
  ])
})

test('舊格式的狀態當作沒有', async ($, on) => {
  engine(on)
  on('state.get', () => ({ value: { value: { tasks: 'broken' }, version: 1 } }))
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /跟 Claude 說句話/ })).toBeDefined()
  await ui.unmount()
})

const HAN = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/

test('英文版：每一頁、每種狀態都沒有漏翻的中文；切換後下一個對話還記得', async ($, on) => {
  const log = `${HOME}/projects/D--work/old.jsonl`
  const { world, clock } = engine(on, {
    [log]: row('user', 1, { content: 'Older task' }, { turnOrigin: 'human' }) +
      row('assistant', 2, { id: 'o1', model: 'claude-opus-5-6', content: [], usage: { output_tokens: 900_000 } }),
    // 別的對話留的紙條存中文。
    [`${HOME}/tappy-tokens/live/s9.json`]: JSON.stringify({
      id: 's9', title: 'Other chat', folder: 'api', kind: 'work', note: '跑指令', helpers: 0, at: START,
      task: { ...usedTask('Other task', START, 400_000), runningSince: START },
    }),
  }, { settings: { plan: 'max' } })
  world.week = 85
  world.tokens = 420_000
  world.cwd = 'D:\\work\\site'
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  const button = await $.ui.mount({ plugin: 'tappy-tokens', component: 'AbovePrompt', surface: 'desktop', props: { hasSurvey: false } } as never)
  await ui.press({ key: 'tab-settings' })
  await ui.press({ key: 'lang-en' })

  const leaks = async () => {
    const seen: string[] = []

    for (const drawn of [ui, button]) {
      for (const type of ['Text', 'Button', 'Link', 'Input', 'Svg']) {
        for (const one of await drawn.findAll({ type })) {
          const source = String(one.props['source'] ?? '')
          const said = [...source.matchAll(/<text[^>]*>([^]*?)<\/text>/g)].map(found => found[1] ?? '')
          seen.push(one.text ?? '', String(one.props['label'] ?? ''), String(one.props['alt'] ?? ''), String(one.props['submitLabel'] ?? ''), ...said)
        }
      }
    }

    // 語言選單本來就兩種語言都寫。
    return [...new Set(seen)].filter(text => HAN.test(text) && !/^(繁體中文|語言 Language)$/.test(text))
  }

  const everyPage = async () => {
    for (const tab of ['now', 'talk', 'past', 'settings']) {
      if ((await ui.find({ key: `tab-${tab}` })) !== undefined) {
        await ui.press({ key: `tab-${tab}` })
        expect([tab, await leaks()]).toEqual([tab, []])
      }
    }
  }

  await everyPage()
  await ask($, world, 'Build the page', 9_000_000, 't1')
  await everyPage()
  await $.turn.start({ turnId: 't2', text: 'Check the page' })
  await $.turn.start({ turnId: 'a1', text: 'Look around', agentId: 'agent-1' })
  await step($, world, 8_000_000, 't2')
  await everyPage()
  await $.session.state({ status: 'waiting' } as never)
  await everyPage()
  await finish($, 't2', 5_000)
  await clock.advance(6_000)
  await ui.press({ key: 'tab-past' })

  for (const back of ['1', '2', '3']) {
    await ui.press({ key: `week-${back}` })
    expect(await leaks()).toEqual([])
  }

  await ui.press({ key: 'tab-settings' })
  await ui.press({ key: 'mode' })
  await everyPage()
  expect(world.toasts.filter(text => HAN.test(text))).toEqual([])
  expect(world.toasts.length).toBeGreaterThan(0)
  expect(world.notices.filter(({ text }) => HAN.test(text))).toEqual([])

  // 換一個對話還是英文；換回中文也行。
  await ui.unmount()
  await button.unmount()
  world.id = 's2'
  await start($)
  const later = await $.ui.mount({ ...pane(), surface: 'desktop' })
  expect(await later.find({ type: 'Button', text: 'Settings' })).toBeDefined()
  await later.press({ key: 'tab-settings' })
  await later.press({ key: 'lang-zh' })
  expect(await later.find({ type: 'Button', text: '繁體中文' })).toBeDefined()
  expect(await later.find({ key: 'lang-en' })).toBeDefined()
  await later.unmount()
})

test('第一次安裝照電腦猜語言，幣別跟著；舊的使用者維持中文', async ($, on) => {
  engine(on, {}, {})
  await start($)
  const ui = await $.ui.mount({ ...pane(), surface: 'desktop' })
  const isChinese = guess() === 'zh'
  expect((await ui.find({ key: `lang-${isChinese ? 'zh' : 'en'}` }))?.props['variant']).toBe('primary')
  // 還沒選方案時換語言，幣別一起換。
  await ui.press({ key: 'lang-en' })
  expect(await ui.find({ type: 'Button', text: 'Home' })).toBeDefined()
  await ui.press({ key: 'tab-settings' })
  expect((await ui.find({ key: 'currency-usd' }))?.props['variant']).toBe('primary')
  await ui.unmount()
})

test('英文的數字、時間和存成中文的短詞', () => {
  speak('en')

  try {
    expect([0, 9_999, 12_345, 82_000, 999_400, 999_600, 18_770_000, 132_000_000, 1_320_000_000].map(count)).toEqual([
      '0', '9,999', '12.3K', '82K', '999K', '1M', '18.8M', '132M', '1.3B',
    ])
    expect([45_000, 240_000, 3_900_000].map(duration)).toEqual(['45 sec', '4 min', '1 h 5 min'])
    // 每一種「正在做什麼」都要有英文。
    const notes = [['Read'], ['Edit'], ['Bash'], ['WebSearch'], ['Agent'], ['browser'], ['Skill'], []].map(noteOf)
    expect([...notes, '寫回答', '開始前的了解', '小幫手', '（自動執行）'].filter(note => HAN.test(stored(note)))).toEqual([])
    expect(storedTitle('排程：daily report')).toBe('Scheduled: daily report')
    expect(storedTitle('my own words')).toBe('my own words')
  } finally {
    speak('zh')
  }

  expect(say('中', 'en')).toBe('中')
})
