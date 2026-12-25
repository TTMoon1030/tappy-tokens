import type { ElementTable } from 'claude-code'

import type {
  Conversation,
  Importing,
  Kind,
  LiveRow,
  Look,
  Mood,
  Past,
  PastRow,
  Task,
  Viewed,
} from '../types'
import { isHeavy } from './alarm'
import { badge } from './badge'
import { clock, count, dollars, duration, fit, money, percent, taiwanDollars } from './format'
import { paceOf } from './pace'
import type { Pace, Week } from './pace'
import {
  ALLOWANCE_SOURCE,
  PLANS,
  PLANS_CHECKED_ON,
  PLAN_IDS,
  PLAN_SOURCE,
  allowanceOf,
  correction,
  countsAt,
  inBasis,
  shareOn,
  weekFraction,
  weeklyFee,
} from './plans'
import { CHECKED_ON, CURRENT, SOURCE, WRITE_1H, WRITE_5M, nameOf, priceOf } from './prices'
import type { Price } from './prices'
import { tally } from './live'
import { FACES, filmOf, robot } from './robot'
import { ALARMS, alarmWords, drawSimple } from './simple'
import { ACCENT, FULL, GRAY, capsule, columns, playOnce, ring, roomFor, rowsFor } from './shapes'
import type { Part } from './shapes'
import { KINDS, costOf, spendOfTask, sum, tokensOf, usdOf } from './tally'

export type Ui = Pick<ElementTable, 'Box' | 'Text' | 'Button' | 'Input' | 'Link'>

export type Scene = {
  now: Conversation
  past: Past | null
  importing: Importing | null
  viewed: Viewed | null
  look: Look
  at: number
  /** 面板內容有幾格寬。 */
  columns: number
  /** 終端機沒有這個元件。 */
  Svg: ElementTable<'desktop'>['Svg'] | undefined
  week: Week | undefined
  /** 對話現在裝了多少 token、上限多少。 */
  context: { tokens?: number; window: number }
  /** 正在整理這個對話。 */
  isTidying: boolean
  tidy: () => void
  mood: Mood
  /** 別的對話現在在做什麼。 */
  others: readonly LiveRow[]
  show: (tab: Look['tab']) => void
  /** 「本週」翻到幾週前。 */
  showWeek: (weeksAgo: number) => void
  toggle: (taskId: string, isOpen: boolean) => void
  choose: (choice: Partial<Omit<Look, 'tab' | 'open' | 'enteredAt' | 'weeksAgo'>>) => void
  setRate: (text: string) => void
  setAllowance: (text: string) => void
  importOld: () => void
  viewRow: (row: Pick<PastRow, 'ids' | 'title'>) => void
}

/** 同一組顏色在亮底、暗底都過得了對比與色盲檢查；相鄰順序也是檢查過的，不要調換。 */
const COLORS: Readonly<Record<Kind, string>> = {
  output: '#338ced',
  write: '#e76624',
  read: '#00a888',
  input: '#d28e05',
}

const NAMES: Readonly<Record<Kind, string>> = {
  output: '輸出',
  write: '快取寫入',
  read: '快取讀取',
  input: '輸入',
}

const MEANINGS: Readonly<Record<Kind, string>> = {
  output: 'Claude 想的和寫的',
  write: '第一次讀進去，或過期後重存的內容',
  read: '存過的內容，每一步都會重讀一次',
  input: '沒有存進快取的新內容',
}

/** 剛打開的那一下才播進場動畫；之後數字更新不重播，免得一直閃。 */
const isEntering = ({ at, look }: Scene): boolean => at - look.enteredAt < 900

/** 一次最多列這麼多任務，再多畫面會變慢；合計還是全部都算。 */
const MOST_TASKS = 50

/** 單價表超過這麼多天沒更新就提醒。 */
const STALE_DAYS = 60

/** 小於這個美元數的「其他」只是四捨五入的誤差，不列。 */
const NOTABLE = 0.0005

const swatch = ({ Text }: Ui, kind: Kind) => (
  <Text size="caption" color={COLORS[kind]}>
    ●
  </Text>
)

const bar = ({ Box }: Ui, { Svg }: Scene, parts: readonly Part[], height: number, alt: string) => {
  if (Svg !== undefined) {
    // 外面一定要有框撐住高度，見 shapes.ts 的 rowsFor。
    const pixels = Math.round(height * 0.62)

    return (
      <Box flexDirection="column" minHeight={rowsFor(pixels)}>
        <Svg source={capsule(parts, height)} alt={alt} width={FULL} height={pixels} />
      </Box>
    )
  }

  return (
    <Box width="100%" height={1}>
      {parts
        .filter(part => part.share >= 0.005)
        .map(({ share, color }) => (
          <Box width={`${Math.round(share * 100)}%`} height={1} backgroundColor={color} />
        ))}
    </Box>
  )
}

const hairline = ({ Box }: Ui, { Svg }: Scene) =>
  Svg !== undefined && <Box height={0.05} width="100%" backgroundColor={`${GRAY}40`} />

/** 左邊名稱、右邊數值，像「設定」裡的一列。 */
const fact = ({ Box, Text }: Ui, name: string, value: string) => (
  <Box justifyContent="space-between" gap="sm">
    <Text size="footnote" dimColor>
      {name}
    </Text>
    <Text size="footnote" tabular>
      {value}
    </Text>
  </Box>
)

/** 同樣的用量，換成各方案會佔週用量幾 %。 */
const planComparison = (ui: Ui, look: Look, title: string, share: number, usesFable: boolean) => {
  const { Box, Text } = ui

  return (
    <Box flexDirection="column" gap="xs">
      <Text size="caption" dimColor>
        {title}
      </Text>
      {PLAN_IDS.map(plan => {
        const there = shareOn(share, look, plan)
        const value =
          plan === 'pro' && usesFable
            ? '方案不含 Fable'
            : there > 1
              ? `${percent(there)}，超過一週額度`
              : percent(there)

        return fact(ui, plan === look.plan ? `${PLANS[plan].name}（目前）` : PLANS[plan].name, value)
      })}
    </Box>
  )
}

export type Option<T> = readonly [value: T, label: string]

/** 一排按鈕選一個，像分段控制項。 */
export const picker = <T extends string>(
  { Box, Button }: Ui,
  name: string,
  options: readonly Option<T>[],
  held: T,
  pick: (value: T) => void,
) => (
  <Box gap="xs">
    {options.map(([value, label]) => (
      <Button
        key={`${name}-${value}`}
        label={label}
        variant={value === held ? 'primary' : 'secondary'}
        onPress={() => pick(value)}
      />
    ))}
  </Box>
)

/** 展開後的明細：四種 token 各是「數量 × 每百萬單價 ＝ 成本」。 */
const details = (ui: Ui, scene: Scene, raw: Task, task: Task) => {
  const { Box, Text } = ui
  const { look } = scene
  const spend = spendOfTask(task)
  const whole = usdOf(spend)
  const agents = sum(Object.values(task.agents))
  const models = [...new Set([...Object.keys(task.main), ...Object.keys(task.agents)])]
  const spendOn = (model: string) =>
    sum([task.main[model], task.agents[model]].filter(held => held !== undefined))
  const unpriced = models.filter(model => priceOf(model) === undefined)

  return (
    <Box flexDirection="column" gap="xs" paddingTop="xs" paddingBottom="xs">
      {whole > 0 &&
        bar(
          ui,
          scene,
          KINDS.map(kind => ({ share: spend[kind].usd / whole, color: COLORS[kind] })),
          14,
          `成本組成：${KINDS.map(kind => `${NAMES[kind]} ${percent(spend[kind].usd / whole)}`).join('、')}`,
        )}
      <Box justifyContent="flex-end">
        <Text size="caption" dimColor>
          token × 每百萬單價
        </Text>
        <Box width="24%" justifyContent="flex-end">
          <Text size="caption" dimColor>
            成本
          </Text>
        </Box>
      </Box>
      {KINDS.filter(kind => spend[kind].tokens > 0).map(kind => (
        <Box>
          <Box width="30%" gap={0.75}>
            {swatch(ui, kind)}
            <Text size="footnote">{NAMES[kind]}</Text>
          </Box>
          <Box width="46%" justifyContent="flex-end">
            <Text size="footnote" tabular dimColor>
              {count(spend[kind].tokens)}
              {spend[kind].usd > 0 &&
                ` × ${money((spend[kind].usd / spend[kind].tokens) * 1_000_000, look)}`}
            </Text>
          </Box>
          <Box width="24%" justifyContent="flex-end">
            <Text size="footnote" tabular>
              {money(spend[kind].usd, look)}
            </Text>
          </Box>
        </Box>
      ))}
      {hairline(ui, scene)}
      {task.other > NOTABLE && fact(ui, '搜尋、壓縮對話等', money(task.other, look))}
      {models.length > 1
        ? models.map(model => fact(ui, nameOf(model), money(usdOf(spendOn(model)), look)))
        : fact(ui, '模型', nameOf(models[0] ?? ''))}
      {tokensOf(agents) > 0 && fact(ui, '其中子代理與背景工作', money(usdOf(agents), look))}
      {look.basis === 'plan' && fact(ui, '照 API 定價', money(costOf(raw), look))}
      {hairline(ui, scene)}
      {planComparison(
        ui,
        look,
        '同樣的任務，在各方案佔週用量',
        weekFraction(raw, look),
        models.some(model => nameOf(model).startsWith('Fable')),
      )}
      {unpriced.length > 0 && (
        <Text size="caption" color="warning">
          單價表沒有 {unpriced.join('、')}，成本改用 Claude Code 自己的估算。
        </Text>
      )}
    </Box>
  )
}

/** 右邊兩行：金額，和佔一週額度的百分比。 */
const amount = ({ Box, Text }: Ui, usd: number, share: number, look: Look) => (
  <Box flexDirection="column" alignItems="flex-end" flexShrink={0}>
    <Text tabular weight="semibold">
      {money(usd, look)}
    </Text>
    <Text size="caption" tabular dimColor>
      週用量 {percent(share)}
    </Text>
  </Box>
)

const taskRow = (ui: Ui, scene: Scene, raw: Task, isOpen: boolean, most: number) => {
  const { Box, Button, Text } = ui
  const task = inBasis(raw, scene.look)
  const cost = costOf(task)
  const tokens = tokensOf(spendOfTask(task))
  const isRunning = task.runningSince !== null
  const ms = task.ms + (task.runningSince === null ? 0 : scene.at - task.runningSince)

  return (
    <Box key={`task-row-${task.id}`} flexDirection="column" gap="xs">
      <Box justifyContent="space-between" gap="sm">
        <Box flexDirection="column" flexShrink={1}>
          <Button
            key={`task-${task.id}`}
            plain
            hover={{ underline: true }}
            label={`${isOpen ? '▾' : '▸'} ${fit(task.title, Math.max(12, scene.columns - 17))}`}
            onPress={() => scene.toggle(task.id, isOpen)}
          />
          <Text size="caption" dimColor>
            {isRunning ? `進行中 ${duration(ms)}` : `${clock(task.startedAt, scene.at)} · ${duration(ms)}`} ·{' '}
            {count(tokens)} token
          </Text>
        </Box>
        {amount(ui, cost, weekFraction(raw, scene.look), scene.look)}
      </Box>
      {isOpen && tokens > 0
        ? details(ui, scene, raw, task)
        : bar(ui, scene, [{ share: cost / most, color: GRAY }], 8, `最貴任務的 ${percent(cost / most)}`)}
    </Box>
  )
}

/** 步調的顏色一定配文字，不單靠顏色說話。 */
const PACE: Readonly<Record<Pace['level'], { color: string; words: string }>> = {
  calm: { color: ACCENT, words: '用得比時間慢' },
  fast: { color: '#e76624', words: '用得比時間稍快' },
  risky: { color: '#dc3c3d', words: '用得太快' },
}

/** 帳號這週的額度夠不夠用：現在的步調，和照這速度會怎樣。 */
const paceNote = ({ Box, Text }: Ui, { week, at }: Scene, pace: Pace) => {
  const resets = clock(Date.parse(week?.resetsAt ?? ''), at)
  const forecast =
    pace.runsOutAt !== undefined
      ? `照這速度 ${clock(pace.runsOutAt, at)} 用完`
      : pace.projected === undefined
        ? '滿一天後開始預估'
        : `照這速度，重置時約 ${percent(Math.min(1, pace.projected))}`

  return (
    <Box flexDirection="column" gap={0.25}>
      <Text size="footnote" weight="medium">
        {pace.used >= 1 ? '本週額度用完了' : PACE[pace.level].words}
      </Text>
      <Text size="caption" dimColor>
        時間過了 {percent(pace.elapsed)} · 額度用了 {percent(pace.used)}
      </Text>
      <Text size="caption" dimColor>
        {pace.used < 1 && `${forecast} · `}
        {resets} 重置
      </Text>
    </Box>
  )
}

/** 本週額度的圓環：整個帳號用掉的，不只這個對話。 */
const weekRing = ({ Box, Text }: Ui, scene: Scene, pace: Pace | undefined) => {
  const { Svg, week } = scene

  return week !== undefined && (
    <Box flexDirection="column" alignItems="center" gap="xs" flexShrink={0}>
      {Svg !== undefined && (
        <Box flexDirection="column" minHeight={rowsFor(64)}>
          <Svg
            source={ring(week.percentUsed / 100, 64, PACE[pace?.level ?? 'calm'].color, {
              ...(pace && { elapsed: pace.elapsed }),
              isEntering: isEntering(scene),
            })}
            alt={`帳號本週額度已用 ${week.percentUsed}%`}
            width={64}
            height={64}
          />
        </Box>
      )}
      <Text size="caption" dimColor>
        帳號本週 {week.percentUsed}%
      </Text>
    </Box>
  )
}

/** 一句話說明金額怎麼來的；細節在「換算方式」。 */
const basisNote = ({ Text }: Ui, look: Look) => (
  <Text size="caption" dimColor>
    {look.basis === 'plan'
      ? `${PLANS[look.plan].name} 週費照用量比例分攤，是估計值。`
      : '照官方 API 定價估算，訂閱方案內的用量不會另外收費。'}
  </Text>
)

/** 一段對話：合計、步調、每次任務。「這個對話」和點進去看的對話共用。 */
const conversationView = (ui: Ui, scene: Scene, tasks: readonly Task[], isCurrent: boolean) => {
  const { Box, Text } = ui
  const { look } = scene
  const newest = [...tasks].reverse()
  const costs = tasks.map(task => costOf(inBasis(task, look)))
  const usd = costs.reduce((n, cost) => n + cost, 0)
  const share = tasks.reduce((n, task) => n + weekFraction(task, look), 0)
  const most = Math.max(...costs, Number.MIN_VALUE)
  const openId = look.open ?? newest[0]?.id
  const pace = isCurrent && scene.week ? paceOf(scene.week, scene.at) : undefined

  return (
    <Box flexDirection="column" gap="lg">
      <Box justifyContent="space-between" alignItems="center" gap="md">
        <Box flexDirection="column" gap={0.25}>
          <Text size="title" weight="bold">
            {money(usd, look)}
          </Text>
          <Text size="heading" weight="medium">
            週用量 {percent(share)}
          </Text>
          <Text size="caption" dimColor>
            {look.isTwd ? dollars(usd) : taiwanDollars(usd, look.rate)} · {tasks.length} 次任務 ·{' '}
            {count(tokensOf(sum(tasks.map(spendOfTask))))} token
          </Text>
        </Box>
        {isCurrent && weekRing(ui, scene, pace)}
      </Box>
      {pace !== undefined && paceNote(ui, scene, pace)}
      <Box flexDirection="column" gap="md">
        {newest
          .slice(0, MOST_TASKS)
          .map(task => taskRow(ui, scene, task, task.id === openId, most))}
      </Box>
      <Box flexDirection="column" gap="xs">
        {newest.length > MOST_TASKS && (
          <Text size="caption" dimColor>
            只列最新 {MOST_TASKS} 次，合計包含全部 {newest.length} 次。
          </Text>
        )}
        {isCurrent && scene.now.note !== '' && (
          <Text size="caption" color="warning">
            {scene.now.note}
          </Text>
        )}
        {basisNote(ui, look)}
      </Box>
    </Box>
  )
}

const nowTab = (ui: Ui, scene: Scene) =>
  scene.now.tasks.length === 0 ? (
    <ui.Text dimColor>送出一則訊息，這裡就會開始記。</ui.Text>
  ) : (
    conversationView(ui, scene, scene.now.tasks, true)
  )

/** 從「所有對話」點進來的那一個。 */
const viewedTab = (ui: Ui, scene: Scene, viewed: Viewed) => {
  const { Box, Button, Text } = ui

  return (
    <Box flexDirection="column" gap="md">
      <Box>
        <Button key="back" label="‹ 所有對話" onPress={() => scene.show('past')} />
      </Box>
      <Text weight="semibold" maxLines={2}>
        {viewed.title}
      </Text>
      {conversationView(ui, scene, viewed.tasks, false)}
    </Box>
  )
}

const pastRow = (ui: Ui, scene: Scene, row: PastRow, most: number) => {
  const { Box, Button, Text } = ui

  return (
    <Box key={`past-row-${row.ids[0]}`} flexDirection="column" gap="xs">
      <Box justifyContent="space-between" gap="sm">
        <Box flexDirection="column" flexShrink={1}>
          <Button
            key={`past-${row.ids[0]}`}
            plain
            hover={{ underline: true }}
            label={`${fit(row.title, Math.max(12, scene.columns - 17))} ›`}
            onPress={() => scene.viewRow(row)}
          />
          <Text size="caption" dimColor wrap="truncate-end">
            {clock(row.at, scene.at)} · {row.folder} ·{' '}
            {row.ids.length > 1 ? `跑了 ${row.ids.length} 次` : `${row.count} 次任務`}
          </Text>
        </Box>
        {amount(ui, row.usd, row.share, scene.look)}
      </Box>
      {bar(ui, scene, [{ share: row.usd / most, color: GRAY }], 8, `最貴對話的 ${percent(row.usd / most)}`)}
    </Box>
  )
}

/** 終端機不能畫 SVG，用高低不同的方塊字代替。 */
const BLOCKS = '▁▂▃▄▅▆▇█'

const dailyChart = ({ Box, Text }: Ui, scene: Scene, days: Past['days']) => {
  const { Svg, look, at } = scene
  const values = days.map(day => day.usd)
  const top = days.reduce((held, day) => (day.usd > held.usd ? day : held))
  const dayOf = (time: number) => clock(time, at + 86_400_000).split(' ')[0]
  const height = (usd: number) => Math.round((usd / Math.max(top.usd, Number.MIN_VALUE)) * 7)

  return (
    <Box flexDirection="column" gap="xs">
      <Box justifyContent="space-between">
        <Text weight="semibold">每天</Text>
        {top.usd > 0 && (
          <Text size="caption" dimColor>
            最高 {dayOf(top.at)} {money(top.usd, look)}
          </Text>
        )}
      </Box>
      {Svg === undefined ? (
        <Text>{values.map(usd => BLOCKS[height(usd)]).join('')}</Text>
      ) : (
        <Box flexDirection="column" minHeight={roomFor(scene.columns, 110 / 600)}>
          <Svg
            source={playOnce(look.enteredAt, isEntering(scene), isNew => columns(values, 110, isNew))}
            alt={`最近 14 天每天的用量：${days.map(day => `${dayOf(day.at)} ${money(day.usd, look)}`).join('、')}`}
          />
        </Box>
      )}
      <Box justifyContent="space-between">
        <Text size="caption" dimColor>
          {dayOf(days[0]?.at ?? at)}
        </Text>
        <Text size="caption" dimColor>
          今天
        </Text>
      </Box>
    </Box>
  )
}

const pastTab = (ui: Ui, scene: Scene) => {
  const { Box, Button, Text } = ui
  const { past, look, importing } = scene

  if (past === null) {
    return <Text dimColor>正在讀取…</Text>
  }

  if (past.problem !== undefined) {
    return (
      <Box flexDirection="column" gap="sm">
        <Text color="warning">{past.problem}</Text>
        <Box>
          <Button key="retry" label="再試一次" onPress={() => scene.show('past')} />
        </Box>
      </Box>
    )
  }

  const most = Math.max(...past.rows.map(row => row.usd), Number.MIN_VALUE)
  const tiles = [
    ['今天', past.today, `週用量 ${percent(past.today.share)}`],
    ['7 天', past.week, `週用量 ${percent(past.week.share)}`],
    ['30 天', past.month, `${count(past.month.tokens)} token`],
  ] as const

  return (
    <Box flexDirection="column" gap="lg">
      <Box justifyContent="space-between" gap="sm">
        {tiles.map(([name, total, below]) => (
          <Box flexDirection="column" width="33%">
            <Text size="caption" dimColor>
              {name}
            </Text>
            <Text size="heading" weight="bold">
              {money(total.usd, look)}
            </Text>
            <Text size="caption" dimColor>
              {below}
            </Text>
          </Box>
        ))}
      </Box>
      {dailyChart(ui, scene, past.days)}
      {planComparison(ui, look, '最近 7 天的用量，在各方案佔週用量', past.week.share, false)}
      <Box flexDirection="column" gap="md">
        {picker(ui, 'sort', [['recent', '最近'], ['cost', '花最多']], look.sort, sort =>
          scene.choose({ sort }),
        )}
        {past.rows.map(row => pastRow(ui, scene, row, most))}
      </Box>
      <Box flexDirection="column" gap="xs">
        {importing === null ? (
          <Box>
            <Button key="import" label="補算最近 30 天的舊對話" onPress={scene.importOld} />
          </Box>
        ) : (
          <Text size="caption" dimColor>
            正在補算 {importing.done}／{importing.total}…
          </Text>
        )}
        {basisNote(ui, look)}
      </Box>
    </Box>
  )
}

const PRICE_COLUMNS: readonly (readonly [string, string, (price: Price) => number])[] = [
  ['輸出', '14%', price => price.output],
  ['寫入 5 分', '19%', price => price.input * WRITE_5M],
  ['寫入 1 時', '19%', price => price.input * WRITE_1H],
  ['讀取', '12%', price => price.read],
  ['輸入', '12%', price => price.input],
]

const priceTable = (ui: Ui, scene: Scene) => {
  const { Box, Text } = ui
  const used = scene.now.tasks.flatMap(task => [
    ...Object.keys(task.main),
    ...Object.keys(task.agents),
  ])
  const listed = [...new Map([...CURRENT, ...used].map(model => [nameOf(model), model])).values()]
  const cell = (text: string, width: string, isDim: boolean) => (
    <Box width={width} justifyContent="flex-end">
      <Text size="caption" tabular dimColor={isDim}>
        {text}
      </Text>
    </Box>
  )

  return (
    <Box flexDirection="column" gap="xs">
      <Box>
        <Box width="24%" />
        {PRICE_COLUMNS.map(([name, width]) => cell(name, width, true))}
      </Box>
      {listed.map(model => {
        const price = priceOf(model)

        return (
          <Box>
            <Box width="24%">
              <Text size="caption" wrap="truncate-end">
                {nameOf(model)}
              </Text>
            </Box>
            {price === undefined
              ? cell('沒有這個模型的單價', '76%', true)
              : PRICE_COLUMNS.map(([, width, usd]) =>
                  cell(money(usd(price), scene.look).replace(/^(NT|US)\$/, ''), width, false),
                )}
          </Box>
        )
      })}
    </Box>
  )
}

const settingsTab = (ui: Ui, scene: Scene) => {
  const { Box, Button, Input, Link, Text } = ui
  const { look, week } = scene
  const { name, monthly } = PLANS[look.plan]
  const resets = Date.parse(week?.resetsAt ?? '')
  const section = (title: string) => <Text weight="semibold">{title}</Text>

  return (
    <Box flexDirection="column" gap="lg">
      <Box flexDirection="column" gap="xs">
        {section('金額顯示')}
        {picker(ui, 'basis', [['plan', '訂閱費'], ['api', 'API 定價']], look.basis, basis =>
          scene.choose({ basis }),
        )}
        {picker(ui, 'currency', [['twd', '台幣'], ['usd', '美元']], look.isTwd ? 'twd' : 'usd', held =>
          scene.choose({ isTwd: held === 'twd' }),
        )}
        <Input
          key="rate"
          label="1 美元換幾元台幣"
          value={String(look.rate)}
          submitLabel="更新"
          onSubmit={scene.setRate}
        />
      </Box>
      <Box flexDirection="column" gap="xs">
        {section('踢踢待在哪')}
        {picker(
          ui,
          'seat',
          [
            ['band', '輸入框上方'],
            ['widget', '浮動小視窗'],
            ['off', '不出現'],
          ],
          look.seat,
          seat => scene.choose({ seat }),
        )}
        <Text size="caption" dimColor>
          {look.seat === 'widget'
            ? '可以拖到聊天區的角落或側邊欄；展開它就是這個面板。'
            : '隨時輸入 /tappy 打開面板。'}
        </Text>
      </Box>
      <Box flexDirection="column" gap="xs">
        {section('用很多時提醒我')}
        {picker(ui, 'alarm', ALARMS, look.alarm, alarm => scene.choose({ alarm }))}
        <Text size="caption" dimColor>
          {alarmWords(look)}
        </Text>
      </Box>
      <Box flexDirection="column" gap="xs">
        {section('訂閱方案')}
        {picker(
          ui,
          'plan',
          PLAN_IDS.map(plan => [plan, PLANS[plan].name] as const),
          look.plan,
          plan => scene.choose({ plan }),
        )}
        {fact(ui, '月費', money(monthly, look))}
        {fact(ui, '每週約', money(weeklyFee(look.plan), look))}
        {week !== undefined && fact(ui, '帳號本週已用', `${week.percentUsed}%`)}
        {!Number.isNaN(resets) && fact(ui, '額度重置', clock(resets, scene.at))}
        <Input
          key="allowance"
          label="一週總用量，照 API 定價（美元）"
          value={String(allowanceOf(look))}
          submitLabel="更新"
          onSubmit={scene.setAllowance}
        />
        {look.allowances[look.plan] !== undefined && (
          <Box>
            <Button
              key="reset-allowance"
              label={`恢復預設 ${allowanceOf({ ...look, allowances: {} })}`}
              onPress={() => {
                const { [look.plan]: _, ...allowances } = look.allowances
                scene.choose({ allowances })
              }}
            />
          </Box>
        )}
        <Text size="caption" dimColor>
          訂閱費 ＝ {name} 週費 × 這些用量佔一週總用量的比例。額度沒用滿，加起來會比週費少。
          {countsAt(scene.at) < 1 && '現在是官方活動期間，用量只算一半，已經算進去。'}
        </Text>
        <Text size="caption" dimColor>
          月費來自 <Link href={PLAN_SOURCE}>官方方案頁</Link>。一週總用量官方沒公布，預設用{' '}
          <Link href={ALLOWANCE_SOURCE}>第三方實測</Link>，{PLANS_CHECKED_ON} 查的。
          {correction(look) > 1 &&
            `你的帳號實際用得比那更久，所以已放大 ${correction(look).toFixed(2)} 倍。`}
        </Text>
      </Box>
      <Box flexDirection="column" gap="xs">
        {section(`API 單價，每百萬 token（${look.isTwd ? '台幣' : '美元'}）`)}
        {scene.at - Date.parse(CHECKED_ON) > STALE_DAYS * 86_400_000 && (
          <Text size="caption" color="warning">
            單價超過 {STALE_DAYS} 天沒更新，官方可能已經改價或出新模型。
          </Text>
        )}
        {priceTable(ui, scene)}
        <Text size="caption" dimColor>
          Haiku 5.5 單次輸入超過 10 萬 token 是 5 倍，快速模式是 2 倍。來自{' '}
          <Link href={SOURCE}>官方定價頁</Link>，{CHECKED_ON} 查的。
        </Text>
      </Box>
      <Box flexDirection="column" gap="xs">
        {section('四種 token')}
        {KINDS.map(kind => (
          <Box gap={0.75}>
            {swatch(ui, kind)}
            <Text size="footnote">{NAMES[kind]}</Text>
            <Text size="footnote" dimColor>
              {MEANINGS[kind]}
            </Text>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

const TABS: readonly Option<Look['tab']>[] = [
  ['now', '這個對話'],
  ['past', '所有對話'],
  ['settings', '換算方式'],
]

export const drawPane = (ui: Ui, scene: Scene) => {
  const { Box } = ui
  const { tab, isExpert } = scene.look

  if (!isExpert) {
    return drawSimple(ui, scene)
  }

  return (
    <Box flexDirection="column" gap="lg">
      {picker(ui, 'tab', TABS, tab, scene.show)}
      {(tab === 'now' || tab === 'talk') && nowTab(ui, scene)}
      {tab === 'past' &&
        (scene.viewed === null ? pastTab(ui, scene) : viewedTab(ui, scene, scene.viewed))}
      {tab === 'settings' && settingsTab(ui, scene)}
      <Box>
        <ui.Button key="mode" label="回簡單版" onPress={() => scene.choose({ isExpert: false })} />
      </Box>
    </Box>
  )
}

export type BuddyScene = Pick<Scene, 'now' | 'look' | 'week' | 'at' | 'Svg' | 'mood' | 'others'>

/** 這次任務和整個對話各花多少美元。 */
const spentOn = ({ now, look }: Pick<BuddyScene, 'now' | 'look'>) => {
  const task = now.tasks.at(-1)

  return {
    task: task === undefined ? 0 : costOf(inBasis(task, look)),
    all: now.tasks.reduce((n, one) => n + costOf(inBasis(one, look)), 0),
  }
}

/** 這裡沒事、別的對話在等你時，踢踢替它舉手。 */
const caller = ({ mood, others }: BuddyScene): LiveRow | undefined =>
  mood.kind === 'idle' || mood.kind === 'sleep' ? tally(others).waiting[0] : undefined

const isCalling = (scene: BuddyScene): boolean =>
  scene.mood.kind === 'wait' || caller(scene) !== undefined

/** 別的對話的近況，接在後面。 */
const elsewhere = (others: readonly LiveRow[]): string => {
  const { waiting, running } = tally(others)

  return waiting.length > 0
    ? ` · 另外 ${waiting.length} 個在等你`
    : running.length > 0
      ? ` · 另外 ${running.length} 個在跑`
      : ''
}

/** 踢踢要說的話：平常報帳，做事時說在做什麼，要你處理時就直說。 */
const words = (scene: BuddyScene): string => {
  const { now, look, week, mood, others } = scene
  const calling = caller(scene)

  if (calling !== undefined) {
    const more = tally(others).waiting.length - 1

    return `「${fit(calling.title, 20)}」在等你${more > 0 ? `，還有 ${more} 個` : ''}`
  }

  const task = now.tasks.at(-1)
  const usd = spentOn({ now, look })
  const spent =
    task === undefined
      ? ''
      : `${count(tokensOf(spendOfTask(task)))} token · ${money(usd.task, look)}${
          isHeavy(task, look) ? ` · 用掉一週的 ${percent(weekFraction(task, look))}` : ''
        }`
  const total = count(tokensOf(sum(now.tasks.map(spendOfTask))))
  const share = now.tasks.reduce((n, one) => n + weekFraction(one, look), 0)
  const resting =
    task === undefined
      ? '踢踢 Tappy Tokens'
      : `${total} token · ${look.isPaygo === true ? money(usd.all, look) : `週用量 ${percent(share)}`}`
  const team = mood.helpers > 0 ? ` · ${mood.helpers} 個小幫手` : ''
  const left =
    week !== undefined && week.percentUsed >= 80
      ? ` · 本週剩 ${Math.max(0, 100 - week.percentUsed)}%`
      : ''
  const line = {
    idle: resting,
    sleep: resting,
    think: `想一想 · ${spent}${team}`,
    work: `${mood.note} · ${spent}${team}`,
    wait: '等你回覆',
    done: `完成 · 這次 ${spent}`,
    oops: `沒跑完 · 這次 ${spent}`,
  }[mood.kind]

  return `${line}${left}${elsewhere(others)}`
}

const portrait = (scene: BuddyScene, size: number, alt: string) => {
  const { Svg, now, look, week, at, mood } = scene
  const usd = spentOn({ now, look })
  const isResting = mood.kind === 'idle' || mood.kind === 'sleep'

  return Svg !== undefined && (
    <Svg
      source={robot(
        {
          kind: caller(scene) === undefined ? mood.kind : 'wait',
          note: mood.note,
          helpers: mood.helpers,
          // 肚子上的數字：跑任務時算這次任務，休息時顯示整個對話。
          amount: (isResting ? usd.all : usd.task) * (look.isTwd ? look.rate : 1),
          // 取到 5% 一格，額度小小變動時圖不用換。
          left: week && Math.round((1 - week.percentUsed / 100) * 20) / 20,
          tone: { calm: '#dfe8f2', fast: '#ffa526', risky: '#ff5a52' }[
            (week && paceOf(week, at)?.level) ?? 'calm'
          ],
        },
        size,
      )}
      alt={alt}
      width={size}
      height={size}
    />
  )
}

/** 只有 40 像素的地方：專用的小頭像，不放縮小的全身。 */
const small = (scene: BuddyScene) => {
  const { Svg, mood, week } = scene
  const film = filmOf({
    ...mood,
    kind: caller(scene) === undefined ? mood.kind : 'wait',
    left: week && 1 - week.percentUsed / 100,
  })

  return Svg !== undefined && <Svg source={badge(film)} alt="踢踢" width={40} height={40} />
}

/** 輸入框上方：踢踢加一句話，按下去開關面板。 */
export const drawButton = (
  { Box, Button, Text }: Ui,
  scene: BuddyScene,
  toggle: () => void,
) => {
  const label = words(scene)

  if (scene.Svg === undefined) {
    return <Button key="toggle" label={`${FACES[isCalling(scene) ? 'wait' : scene.mood.kind]} ${label}`} onPress={toggle} />
  }

  return (
    <Button key="toggle" label={label} onPress={toggle}>
      <Box alignItems="center" gap={0.75}>
        {small(scene)}
        <Text size="caption" tabular weight={isCalling(scene) ? 'semibold' : 'regular'}>
          {label}
        </Text>
      </Box>
    </Button>
  )
}

/** 浮動小視窗，或面板縮小時：大一點的踢踢，底下一句話。 */
export const drawBuddy = ({ Box, Text }: Ui, scene: BuddyScene) => (
  <Box flexDirection="column" alignItems="center" gap="xs">
    {scene.Svg === undefined ? <Text>{FACES[isCalling(scene) ? 'wait' : scene.mood.kind]}</Text> : portrait(scene, 128, '踢踢')}
    <Text size="caption" tabular weight={isCalling(scene) ? 'semibold' : 'regular'}>
      {words(scene)}
    </Text>
  </Box>
)
