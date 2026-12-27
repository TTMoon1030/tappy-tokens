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
import { many, say, speak, storedTitle } from './lang'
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
import { alarmWords, alarms, drawSimple, langPicker, newVersion, seats, sizeNote, sizePicker } from './simple'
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
  /** 等著換上的新版本；沒有就是 null。 */
  renewal: string | null
  /** 按「換成新版」。 */
  reload: () => void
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

const names = (): Readonly<Record<Kind, string>> => ({
  output: say('輸出', 'Output'),
  write: say('快取寫入', 'Cache write'),
  read: say('快取讀取', 'Cache read'),
  input: say('輸入', 'Input'),
})

const meanings = (): Readonly<Record<Kind, string>> => ({
  output: say('Claude 想的和寫的', 'What Claude thinks and writes'),
  write: say('第一次讀進去，或過期後重存的內容', 'Content read for the first time, or saved again after it expired'),
  read: say('存過的內容，每一步都會重讀一次', 'Saved content, re-read at every step'),
  input: say('沒有存進快取的新內容', 'New content that wasn’t cached'),
})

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
            ? say('方案不含 Fable', 'Fable not included')
            : there > 1
              ? say(`${percent(there)}，超過一週額度`, `${percent(there)}, over the limit`)
              : percent(there)

        return fact(ui, plan === look.plan ? say(`${PLANS[plan].name}（目前）`, `${PLANS[plan].name} (current)`) : PLANS[plan].name, value)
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
  <Box gap="xs" flexWrap="wrap">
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
          `${say('成本組成：', 'Cost breakdown: ')}${KINDS.map(kind => `${names()[kind]} ${percent(spend[kind].usd / whole)}`).join(say('、', ', '))}`,
        )}
      <Box justifyContent="flex-end">
        <Text size="caption" dimColor>
          {say('token × 每百萬單價', 'tokens × price per 1M')}
        </Text>
        <Box width="24%" justifyContent="flex-end">
          <Text size="caption" dimColor>
            {say('成本', 'Cost')}
          </Text>
        </Box>
      </Box>
      {KINDS.filter(kind => spend[kind].tokens > 0).map(kind => (
        <Box>
          <Box width="30%" gap={0.75}>
            {swatch(ui, kind)}
            <Text size="footnote">{names()[kind]}</Text>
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
      {task.other > NOTABLE && fact(ui, say('搜尋、壓縮對話等', 'Search, compacting, etc.'), money(task.other, look))}
      {models.length > 1
        ? models.map(model => fact(ui, nameOf(model), money(usdOf(spendOn(model)), look)))
        : fact(ui, say('模型', 'Model'), nameOf(models[0] ?? ''))}
      {tokensOf(agents) > 0 && fact(ui, say('其中子代理與背景工作', 'Subagents and background'), money(usdOf(agents), look))}
      {look.basis === 'plan' && fact(ui, say('照 API 定價', 'At API prices'), money(costOf(raw), look))}
      {hairline(ui, scene)}
      {planComparison(
        ui,
        look,
        say('同樣的任務，在各方案佔週用量', 'This task, as a share of each plan’s weekly limit'),
        weekFraction(raw, look),
        models.some(model => nameOf(model).startsWith('Fable')),
      )}
      {unpriced.length > 0 && (
        <Text size="caption" color="warning">
          {say(
            `單價表沒有 ${unpriced.join('、')}，成本改用 Claude Code 自己的估算。`,
            `No listed price for ${unpriced.join(', ')}, so the cost uses Claude Code’s own estimate.`,
          )}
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
      {say(`週用量 ${percent(share)}`, `${percent(share)} weekly`)}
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
            label={`${isOpen ? '▾' : '▸'} ${fit(storedTitle(task.title), Math.max(12, scene.columns - 17))}`}
            onPress={() => scene.toggle(task.id, isOpen)}
          />
          <Text size="caption" dimColor>
            {isRunning ? say(`進行中 ${duration(ms)}`, `Running ${duration(ms)}`) : `${clock(task.startedAt, scene.at)} · ${duration(ms)}`} ·{' '}
            {count(tokens)} {say('token', 'tokens')}
          </Text>
        </Box>
        {amount(ui, cost, weekFraction(raw, scene.look), scene.look)}
      </Box>
      {isOpen && tokens > 0
        ? details(ui, scene, raw, task)
        : bar(ui, scene, [{ share: cost / most, color: GRAY }], 8, say(`最貴任務的 ${percent(cost / most)}`, `${percent(cost / most)} of the most expensive task`))}
    </Box>
  )
}

/** 步調的顏色一定配文字，不單靠顏色說話。 */
const paces = (): Readonly<Record<Pace['level'], { color: string; words: string }>> => ({
  calm: { color: ACCENT, words: say('用得比時間慢', 'Under the weekly pace') },
  fast: { color: '#e76624', words: say('用得比時間稍快', 'Slightly over the weekly pace') },
  risky: { color: '#dc3c3d', words: say('用得太快', 'Using it too fast') },
})

/** 帳號這週的額度夠不夠用：現在的步調，和照這速度會怎樣。 */
const paceNote = ({ Box, Text }: Ui, { week, at }: Scene, pace: Pace) => {
  const resets = clock(Date.parse(week?.resetsAt ?? ''), at)
  const forecast =
    pace.runsOutAt !== undefined
      ? say(`照這速度 ${clock(pace.runsOutAt, at)} 用完`, `At this rate, used up by ${clock(pace.runsOutAt, at)}`)
      : pace.projected === undefined
        ? say('滿一天後開始預估', 'Forecast starts after one full day')
        : say(
            `照這速度，重置時約 ${percent(Math.min(1, pace.projected))}`,
            `At this rate, about ${percent(Math.min(1, pace.projected))} by reset`,
          )

  return (
    <Box flexDirection="column" gap={0.25}>
      <Text size="footnote" weight="medium">
        {pace.used >= 1 ? say('本週額度用完了', 'Weekly limit used up') : paces()[pace.level].words}
      </Text>
      <Text size="caption" dimColor>
        {say(
          `時間過了 ${percent(pace.elapsed)} · 額度用了 ${percent(pace.used)}`,
          `${percent(pace.elapsed)} of the week gone · ${percent(pace.used)} of the limit used`,
        )}
      </Text>
      <Text size="caption" dimColor>
        {pace.used < 1 && `${forecast} · `}
        {say(`${resets} 重置`, `${pace.used < 1 ? 'resets' : 'Resets'} ${resets}`)}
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
            source={ring(week.percentUsed / 100, 64, paces()[pace?.level ?? 'calm'].color, {
              ...(pace && { elapsed: pace.elapsed }),
              isEntering: isEntering(scene),
            })}
            alt={say(`帳號本週額度已用 ${week.percentUsed}%`, `Your account has used ${week.percentUsed}% of this week’s limit`)}
            width={64}
            height={64}
          />
        </Box>
      )}
      <Text size="caption" dimColor>
        {say(`帳號本週 ${week.percentUsed}%`, `Account ${week.percentUsed}% weekly`)}
      </Text>
    </Box>
  )
}

/** 一句話說明金額怎麼來的；細節在「換算方式」。 */
const basisNote = ({ Text }: Ui, look: Look) => (
  <Text size="caption" dimColor>
    {look.basis === 'plan'
      ? say(
          `${PLANS[look.plan].name} 週費照用量比例分攤，是估計值。`,
          `An estimate: the ${PLANS[look.plan].name} weekly fee, split by usage.`,
        )
      : say(
          '照官方 API 定價估算，訂閱方案內的用量不會另外收費。',
          'Estimated at official API prices. Usage within a subscription plan isn’t billed separately.',
        )}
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
            {say(`週用量 ${percent(share)}`, `${percent(share)} weekly`)}
          </Text>
          <Text size="caption" dimColor>
            {look.isTwd ? dollars(usd) : taiwanDollars(usd, look.rate)} · {say(`${tasks.length} 次任務`, many(tasks.length, 'task'))} ·{' '}
            {count(tokensOf(sum(tasks.map(spendOfTask))))} {say('token', 'tokens')}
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
            {say(
              `只列最新 ${MOST_TASKS} 次，合計包含全部 ${newest.length} 次。`,
              `Showing the latest ${MOST_TASKS}. The total includes all ${newest.length}.`,
            )}
          </Text>
        )}
        {isCurrent && scene.now.note !== '' && (
          <Text size="caption" color="warning">
            {storedTitle(scene.now.note)}
          </Text>
        )}
        {basisNote(ui, look)}
      </Box>
    </Box>
  )
}

const nowTab = (ui: Ui, scene: Scene) =>
  scene.now.tasks.length === 0 ? (
    <ui.Text dimColor>{say('送出一則訊息，這裡就會開始記。', 'Send a message and tracking starts here.')}</ui.Text>
  ) : (
    conversationView(ui, scene, scene.now.tasks, true)
  )

/** 從「所有對話」點進來的那一個。 */
const viewedTab = (ui: Ui, scene: Scene, viewed: Viewed) => {
  const { Box, Button, Text } = ui

  return (
    <Box flexDirection="column" gap="md">
      <Box>
        <Button key="back" label={say('‹ 所有對話', '‹ All chats')} onPress={() => scene.show('past')} />
      </Box>
      <Text weight="semibold" maxLines={2}>
        {storedTitle(viewed.title)}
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
            label={`${fit(storedTitle(row.title), Math.max(12, scene.columns - 17))} ›`}
            onPress={() => scene.viewRow(row)}
          />
          <Text size="caption" dimColor wrap="truncate-end">
            {clock(row.at, scene.at)} · {row.folder} ·{' '}
            {row.ids.length > 1
              ? say(`跑了 ${row.ids.length} 次`, many(row.ids.length, 'run'))
              : say(`${row.count} 次任務`, many(row.count, 'task'))}
          </Text>
        </Box>
        {amount(ui, row.usd, row.share, scene.look)}
      </Box>
      {bar(ui, scene, [{ share: row.usd / most, color: GRAY }], 8, say(`最貴對話的 ${percent(row.usd / most)}`, `${percent(row.usd / most)} of the most expensive chat`))}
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
        <Text weight="semibold">{say('每天', 'Daily')}</Text>
        {top.usd > 0 && (
          <Text size="caption" dimColor>
            {say('最高', 'Peak')} {dayOf(top.at)} {money(top.usd, look)}
          </Text>
        )}
      </Box>
      {Svg === undefined ? (
        <Text>{values.map(usd => BLOCKS[height(usd)]).join('')}</Text>
      ) : (
        <Box flexDirection="column" minHeight={roomFor(scene.columns, 110 / 600)}>
          <Svg
            source={playOnce(look.enteredAt, isEntering(scene), isNew => columns(values, 110, isNew))}
            alt={`${say('最近 14 天每天的用量：', 'Daily usage, last 14 days: ')}${days.map(day => `${dayOf(day.at)} ${money(day.usd, look)}`).join(say('、', ', '))}`}
          />
        </Box>
      )}
      <Box justifyContent="space-between">
        <Text size="caption" dimColor>
          {dayOf(days[0]?.at ?? at)}
        </Text>
        <Text size="caption" dimColor>
          {say('今天', 'Today')}
        </Text>
      </Box>
    </Box>
  )
}

const pastTab = (ui: Ui, scene: Scene) => {
  const { Box, Button, Text } = ui
  const { past, look, importing } = scene

  if (past === null) {
    return <Text dimColor>{say('正在讀取…', 'Loading…')}</Text>
  }

  if (past.problem !== undefined) {
    return (
      <Box flexDirection="column" gap="sm">
        <Text color="warning">{past.problem}</Text>
        <Box>
          <Button key="retry" label={say('再試一次', 'Try again')} onPress={() => scene.show('past')} />
        </Box>
      </Box>
    )
  }

  const most = Math.max(...past.rows.map(row => row.usd), Number.MIN_VALUE)
  const tiles = [
    [say('今天', 'Today'), past.today, say(`週用量 ${percent(past.today.share)}`, `${percent(past.today.share)} weekly`)],
    [say('7 天', '7 days'), past.week, say(`週用量 ${percent(past.week.share)}`, `${percent(past.week.share)} weekly`)],
    [say('30 天', '30 days'), past.month, `${count(past.month.tokens)} ${say('token', 'tokens')}`],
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
      {planComparison(ui, look, say('最近 7 天的用量，在各方案佔週用量', 'Last 7 days, as a share of each plan’s weekly limit'), past.week.share, false)}
      <Box flexDirection="column" gap="md">
        {picker(ui, 'sort', [['recent', say('最近', 'Recent')], ['cost', say('花最多', 'Highest cost')]], look.sort, sort =>
          scene.choose({ sort }),
        )}
        {past.rows.map(row => pastRow(ui, scene, row, most))}
      </Box>
      <Box flexDirection="column" gap="xs">
        {importing === null ? (
          <Box>
            <Button key="import" label={say('補算最近 30 天的舊對話', 'Import last 30 days')} onPress={scene.importOld} />
          </Box>
        ) : (
          <Text size="caption" dimColor>
            {say(`正在補算 ${importing.done}／${importing.total}…`, `Importing ${importing.done}/${importing.total}…`)}
          </Text>
        )}
        {basisNote(ui, look)}
      </Box>
    </Box>
  )
}

const priceColumns = (): readonly (readonly [string, string, (price: Price) => number])[] => [
  [say('輸出', 'Out'), '14%', price => price.output],
  [say('寫入 5 分', 'W 5m'), '19%', price => price.input * WRITE_5M],
  [say('寫入 1 時', 'W 1h'), '19%', price => price.input * WRITE_1H],
  [say('讀取', 'Read'), '12%', price => price.read],
  [say('輸入', 'In'), '12%', price => price.input],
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
        {priceColumns().map(([name, width]) => cell(name, width, true))}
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
              ? cell(say('沒有這個模型的單價', 'No price listed'), '76%', true)
              : priceColumns().map(([, width, usd]) =>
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
        {section('語言 Language')}
        {langPicker(ui, scene)}
      </Box>
      <Box flexDirection="column" gap="xs">
        {section(say('金額顯示', 'Show amounts as'))}
        {picker(ui, 'basis', [['plan', say('訂閱費', 'Plan fee')], ['api', say('API 定價', 'API prices')]], look.basis, basis =>
          scene.choose({ basis }),
        )}
        {picker(ui, 'currency', [['twd', say('台幣', 'NT$')], ['usd', say('美元', 'US$')]], look.isTwd ? 'twd' : 'usd', held =>
          scene.choose({ isTwd: held === 'twd' }),
        )}
        <Input
          key="rate"
          label={say('1 美元換幾元台幣', 'NT$ per US$1')}
          value={String(look.rate)}
          submitLabel={say('更新', 'Update')}
          onSubmit={scene.setRate}
        />
      </Box>
      <Box flexDirection="column" gap="xs">
        {section(say('踢踢待在哪', 'Where Tappy stays'))}
        {picker(ui, 'seat', seats(), look.seat, seat => scene.choose({ seat }))}
        <Text size="caption" dimColor>
          {look.seat === 'widget'
            ? say(
                '可以拖到聊天區的角落或側邊欄；展開它就是這個面板。',
                'Drag it to a corner of the chat or to the sidebar. Expand it to see this panel.',
              )
            : say('隨時輸入 Call TT 或 /tappy 打開並重新整理面板，不花 token。', 'Type Call TT or /tappy any time to open and refresh this panel. It uses no tokens.')}
        </Text>
      </Box>
      {look.seat !== 'off' && scene.Svg !== undefined && (
        <Box flexDirection="column" gap="xs">
          {section(say('踢踢的大小', 'Tappy’s size'))}
          {sizePicker(ui, scene)}
          <Text size="caption" dimColor>
            {sizeNote()}
          </Text>
        </Box>
      )}
      <Box flexDirection="column" gap="xs">
        {section(say('用很多時提醒我', 'Tell me about heavy use'))}
        {picker(ui, 'alarm', alarms(), look.alarm, alarm => scene.choose({ alarm }))}
        <Text size="caption" dimColor>
          {alarmWords(look)}
        </Text>
      </Box>
      <Box flexDirection="column" gap="xs">
        {section(say('訂閱方案', 'Subscription plan'))}
        {picker(
          ui,
          'plan',
          PLAN_IDS.map(plan => [plan, PLANS[plan].name] as const),
          look.plan,
          plan => scene.choose({ plan }),
        )}
        {fact(ui, say('月費', 'Monthly fee'), money(monthly, look))}
        {fact(ui, say('每週約', 'Per week, about'), money(weeklyFee(look.plan), look))}
        {week !== undefined && fact(ui, say('帳號本週已用', 'Account used this week'), `${week.percentUsed}%`)}
        {!Number.isNaN(resets) && fact(ui, say('額度重置', 'Limit resets'), clock(resets, scene.at))}
        <Input
          key="allowance"
          label={say('一週總用量，照 API 定價（美元）', 'Weekly total at API prices (US$)')}
          value={String(allowanceOf(look))}
          submitLabel={say('更新', 'Update')}
          onSubmit={scene.setAllowance}
        />
        {look.allowances[look.plan] !== undefined && (
          <Box>
            <Button
              key="reset-allowance"
              label={say(
                `恢復預設 ${allowanceOf({ ...look, allowances: {} })}`,
                `Use default ${allowanceOf({ ...look, allowances: {} })}`,
              )}
              onPress={() => {
                const { [look.plan]: _, ...allowances } = look.allowances
                scene.choose({ allowances })
              }}
            />
          </Box>
        )}
        <Text size="caption" dimColor>
          {say(
            `訂閱費 ＝ ${name} 週費 × 這些用量佔一週總用量的比例。額度沒用滿，加起來會比週費少。`,
            `Plan fee = ${name} weekly fee × this usage’s share of the weekly total. If you don’t use the whole limit, it adds up to less than the weekly fee.`,
          )}
          {countsAt(scene.at) < 1 &&
            say(
              '現在是官方活動期間，用量只算一半，已經算進去。',
              ' An official promotion is on, so usage counts as half. That’s already included.',
            )}
        </Text>
        <Text size="caption" dimColor>
          {say('月費來自 ', 'The monthly fee is from the ')}
          <Link href={PLAN_SOURCE}>{say('官方方案頁', 'official plans page')}</Link>
          {say('。一週總用量官方沒公布，預設用 ', '. The weekly total isn’t published, so the default uses ')}
          <Link href={ALLOWANCE_SOURCE}>{say('第三方實測', 'third-party tests')}</Link>
          {say(`，${PLANS_CHECKED_ON} 查的。`, `, checked ${PLANS_CHECKED_ON}.`)}
          {correction(look) > 1 &&
            say(
              `你的帳號實際用得比那更久，所以已放大 ${correction(look).toFixed(2)} 倍。`,
              ` Your account actually lasts longer than that, so it’s scaled up ${correction(look).toFixed(2)}×.`,
            )}
        </Text>
      </Box>
      <Box flexDirection="column" gap="xs">
        {section(
          say(
            `API 單價，每百萬 token（${look.isTwd ? '台幣' : '美元'}）`,
            `API prices per million tokens (${look.isTwd ? 'NT$' : 'US$'})`,
          ),
        )}
        {scene.at - Date.parse(CHECKED_ON) > STALE_DAYS * 86_400_000 && (
          <Text size="caption" color="warning">
            {say(
              `單價超過 ${STALE_DAYS} 天沒更新，官方可能已經改價或出新模型。`,
              `These prices are over ${STALE_DAYS} days old. Prices may have changed, or there may be new models.`,
            )}
          </Text>
        )}
        {priceTable(ui, scene)}
        <Text size="caption" dimColor>
          {say(
            'Haiku 5.5 單次輸入超過 10 萬 token 是 5 倍，快速模式是 2 倍。來自 ',
            'W is a cache write, kept for 5 minutes or 1 hour. Haiku 5.5 costs 5× when a single input is over 100K tokens, and fast mode costs 2×. From the ',
          )}
          <Link href={SOURCE}>{say('官方定價頁', 'official pricing page')}</Link>
          {say(`，${CHECKED_ON} 查的。`, `, checked ${CHECKED_ON}.`)}
        </Text>
      </Box>
      <Box flexDirection="column" gap="xs">
        {section(say('四種 token', 'The four kinds of tokens'))}
        {KINDS.map(kind => (
          <Box gap={0.75}>
            {swatch(ui, kind)}
            <Text size="footnote">{names()[kind]}</Text>
            <Text size="footnote" dimColor>
              {meanings()[kind]}
            </Text>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

const tabs = (): readonly Option<Look['tab']>[] => [
  ['now', say('這個對話', 'This chat')],
  ['past', say('所有對話', 'All chats')],
  ['settings', say('換算方式', 'Settings')],
]

export const drawPane = (ui: Ui, scene: Scene) => {
  speak(scene.look.lang)

  const { Box } = ui
  const { tab, isExpert } = scene.look

  if (!isExpert) {
    return drawSimple(ui, scene)
  }

  return (
    <Box flexDirection="column" gap="lg">
      {picker(ui, 'tab', tabs(), tab, scene.show)}
      {newVersion(ui, scene)}
      {(tab === 'now' || tab === 'talk') && nowTab(ui, scene)}
      {tab === 'past' &&
        (scene.viewed === null ? pastTab(ui, scene) : viewedTab(ui, scene, scene.viewed))}
      {tab === 'settings' && settingsTab(ui, scene)}
      <Box>
        <ui.Button key="mode" label={say('回簡單版', 'Simple view')} onPress={() => scene.choose({ isExpert: false })} />
      </Box>
    </Box>
  )
}

/** 面板畫不出來時：說明原因和怎麼辦，不留一片空白。 */
export const drawTrouble = ({ Box, Text, Button }: Ui, { look, reload }: Pick<Scene, 'look' | 'reload'>, problem: string) => {
  speak(look.lang)

  return (
    <Box flexDirection="column" gap="sm">
      <Text weight="semibold">{say('踢踢的面板畫不出來', 'Tappy can’t draw this panel')}</Text>
      <Text size="footnote">
        {say(
          '多半是這個對話還在用舊版。按一下會把指令填進輸入框，按 Enter 重新載入就好，用量紀錄不會不見。',
          'This chat is probably still on an older version. Press the button to put the command in the prompt box, then Enter to reload. Your usage records are safe.',
        )}
      </Text>
      <Box>
        <Button key="reload" variant="primary" label={say('重新載入踢踢', 'Reload Tappy')} onPress={reload} />
      </Box>
      <Text size="caption" dimColor>{problem}</Text>
    </Box>
  )
}

export type BuddyScene = Pick<Scene, 'now' | 'look' | 'week' | 'at' | 'Svg' | 'mood' | 'others' | 'renewal'>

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
    ? say(` · 另外 ${waiting.length} 個在等你`, ` · ${many(waiting.length, 'other')} waiting`)
    : running.length > 0
      ? say(` · 另外 ${running.length} 個在跑`, ` · ${many(running.length, 'other')} running`)
      : ''
}

/** 踢踢要說的話：平常報帳，做事時說在做什麼，要你處理時就直說。 */
const words = (scene: BuddyScene): string => {
  const { now, look, week, mood, others } = scene
  const calling = caller(scene)

  if (calling !== undefined) {
    const more = tally(others).waiting.length - 1

    const title = fit(storedTitle(calling.title), 20)

    return say(
      `「${title}」在等你${more > 0 ? `，還有 ${more} 個` : ''}`,
      `“${title}” is waiting for you${more > 0 ? `, and ${more} more` : ''}`,
    )
  }

  const task = now.tasks.at(-1)
  const usd = spentOn({ now, look })
  const spent =
    task === undefined
      ? ''
      : `${count(tokensOf(spendOfTask(task)))} ${say('token', 'tokens')} · ${money(usd.task, look)}${
          isHeavy(task, look)
            ? say(` · 用掉一週的 ${percent(weekFraction(task, look))}`, ` · ${percent(weekFraction(task, look))} weekly`)
            : ''
        }`
  const total = count(tokensOf(sum(now.tasks.map(spendOfTask))))
  const share = now.tasks.reduce((n, one) => n + weekFraction(one, look), 0)
  const resting =
    task === undefined
      ? say('踢踢 Tappy Tokens', 'Tappy Tokens')
      : `${total} ${say('token', 'tokens')} · ${look.isPaygo === true ? money(usd.all, look) : say(`週用量 ${percent(share)}`, `${percent(share)} weekly`)}`
  const team = mood.helpers > 0 ? say(` · ${mood.helpers} 個小幫手`, ` · ${many(mood.helpers, 'subagent')}`) : ''
  const left =
    week !== undefined && week.percentUsed >= 80
      ? say(
          ` · 本週剩 ${Math.max(0, 100 - week.percentUsed)}%`,
          ` · ${Math.max(0, 100 - week.percentUsed)}% left this week`,
        )
      : ''
  const line = {
    idle: resting,
    sleep: resting,
    think: `${say('想一想', 'Thinking')} · ${spent}${team}`,
    work: `${storedTitle(mood.note)} · ${spent}${team}`,
    wait: say('等你回覆', 'Waiting for you'),
    done: `${say('完成 · 這次', 'Done ·')} ${spent}`,
    oops: `${say('沒跑完 · 這次', 'Stopped early ·')} ${spent}`,
  }[mood.kind]

  // 忙的時候不插話，閒著才提。
  const fresh = scene.renewal !== null && mood.kind !== 'think' && mood.kind !== 'work' ? say(' · 有新版', ' · New version') : ''

  return `${line}${left}${elsewhere(others)}${fresh}`
}

const portrait = (scene: BuddyScene, size: number, alt: string) => {
  const { Svg, week, at, mood } = scene

  return Svg !== undefined && (
    <Svg
      source={robot(
        {
          kind: caller(scene) === undefined ? mood.kind : 'wait',
          note: mood.note,
          helpers: mood.helpers,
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

/** 原本大小（100%）的小頭像和浮動小視窗，像素。 */
const BADGE = 40
const BUDDY = 128

/** 旁邊的字跟著圖一起放大；app 只有這五種字級。 */
const letters = (size: number): 'caption' | 'footnote' | 'body' | 'heading' | 'title' =>
  size < 120 ? 'caption' : size < 150 ? 'footnote' : size < 180 ? 'body' : size < 220 ? 'heading' : 'title'

/** 輸入框上方：專用的小頭像，不放縮小的全身。 */
const small = (scene: BuddyScene) => {
  const { Svg, mood, week, look } = scene
  const pixels = Math.round((BADGE * look.size) / 100)
  const film = filmOf({
    ...mood,
    kind: caller(scene) === undefined ? mood.kind : 'wait',
    left: week && 1 - week.percentUsed / 100,
  })

  return Svg !== undefined && <Svg source={badge(film)} alt={say('踢踢', 'Tappy')} width={pixels} height={pixels} />
}

/** 輸入框上方：踢踢加一句話，按下去開關面板。 */
export const drawButton = (
  { Box, Button, Text }: Ui,
  scene: BuddyScene,
  toggle: () => void,
) => {
  speak(scene.look.lang)

  const label = words(scene)

  if (scene.Svg === undefined) {
    return <Button key="toggle" label={`${FACES[isCalling(scene) ? 'wait' : scene.mood.kind]} ${label}`} onPress={toggle} />
  }

  return (
    <Button key="toggle" label={label} onPress={toggle}>
      <Box alignItems="center" gap={0.75}>
        {small(scene)}
        <Text size={letters(scene.look.size)} tabular weight={isCalling(scene) ? 'semibold' : 'regular'}>
          {label}
        </Text>
      </Box>
    </Button>
  )
}

/** 浮動小視窗，或面板縮小時：大一點的踢踢，底下一句話。 */
export const drawBuddy = ({ Box, Text }: Ui, scene: BuddyScene) => {
  speak(scene.look.lang)

  return (
    <Box flexDirection="column" alignItems="center" gap="xs">
      {scene.Svg === undefined ? <Text>{FACES[isCalling(scene) ? 'wait' : scene.mood.kind]}</Text> : portrait(scene, Math.round((BUDDY * scene.look.size) / 100), say('踢踢', 'Tappy'))}
      <Text size={letters(scene.look.size)} tabular weight={isCalling(scene) ? 'semibold' : 'regular'}>
        {words(scene)}
      </Text>
    </Box>
  )
}
