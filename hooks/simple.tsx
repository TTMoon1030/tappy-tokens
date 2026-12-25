import type { LiveRow, Look, Past, PlanId, Stage, Task, ThisWeek, Viewed, WeekRow } from '../types'
import { isHeavy } from './alarm'
import { badge } from './badge'
import { clock, count, fit, money, percent, startOfDay } from './format'
import { add, totalOf } from './history'
import { paceOf } from './pace'
import type { Week } from './pace'
import type { Option, Scene, Ui } from './pane'
import { picker } from './pane'
import { PLANS, PLAN_IDS, correction, shareOn, weekFraction } from './plans'
import { filmOf } from './robot'
import { COLORS, CUP_PRICE, coffeeCups, dayBars, fuelGauge, meterBar, office, phaseOf, sceneOf, stageDot } from './scenery'
import type { Slice } from './scenery'
import { FULL, columnsFor, playOnce, roomFor, rowsFor } from './shapes'
import { isLong } from './tidy'
import { VERSION } from './version'
import { freshOf, spendOfTask, sum, tokensOf } from './tally'

/**
 * 平常看的版本。要讓人掌握三件事：這個對話用了多少、每個階段用了多少、本週每個對話各用多少。
 * token 是主角，金額和大冰美只是幫忙感受大小；單價、快取種類這些留在完整數據版。
 */

/** 剛打開的這段時間播進場動畫；大冰美一杯一杯倒，所以比完整數據版久。 */
const ENTRANCE = 2800

const isEntering = ({ at, look }: Scene): boolean => at - look.enteredAt < ENTRANCE

/** 帶進場動畫的圖。 */
const entrance = (scene: Scene, draw: (isEntering: boolean) => string): string =>
  playOnce(scene.look.enteredAt, isEntering(scene), draw)

/** 有固定大小的圖，外面套一個撐得住高度的框；為什麼一定要有框，見 shapes.ts 的 rowsFor。 */
const framed = (
  { Box }: Ui,
  { Svg }: Scene,
  { source, alt, width, height }: { source: string; alt: string; width: number; height: number },
) =>
  Svg !== undefined && (
    <Box
      flexDirection="column"
      flexShrink={0}
      minHeight={rowsFor(height)}
      {...(width < FULL && { minWidth: columnsFor(width) })}
    >
      <Svg source={source} alt={alt} width={width} height={height} />
    </Box>
  )

/** 一條橫條，height 是像素。 */
const strip = (ui: Ui, scene: Scene, slices: readonly Slice[], alt: string, height = 8) =>
  framed(ui, scene, {
    source: entrance(scene, isNew => meterBar(slices, 14, isNew)),
    alt,
    width: FULL,
    height,
  })

/** 整欄寬的圖，先佔好位置。ratio 是高除以寬。 */
const roomy = ({ Box }: Ui, { columns }: Scene, ratio: number, picture: unknown) => (
  <Box flexDirection="column" minHeight={roomFor(columns, ratio)}>
    {picture as never}
  </Box>
)

const card = ({ Box }: Ui, ...children: unknown[]) => (
  <Box
    flexDirection="column"
    gap="sm"
    borderStyle="round"
    borderColor={`${COLORS.GRAY}40`}
    paddingX="sm"
    paddingY="xs"
  >
    {children as never}
  </Box>
)

const WEEKDAYS = '日一二三四五六'

/** 今天 14:20、明天 14:20、週四 14:20；一週以外寫日期。 */
export const when = (at: number, now: number): string => {
  const day = new Date(at)
  const time = `${String(day.getHours()).padStart(2, '0')}:${String(day.getMinutes()).padStart(2, '0')}`
  const away = Math.round((startOfDay(at) - startOfDay(now)) / 86_400_000)
  const near = { '-1': '昨天', '0': '今天', '1': '明天' }[String(away)]

  return `${near ?? (Math.abs(away) < 7 ? `週${WEEKDAYS[day.getDay()]}` : `${day.getMonth() + 1}/${day.getDate()}`)} ${time}`
}

/** 把金額講成大冰美。 */
export const inCoffee = (cups: number): string =>
  cups === 0
    ? '還沒花到'
    : cups < 0.1
      ? '不到一口大冰美'
      : `約 ${cups < 10 ? cups.toFixed(1) : Math.round(cups)} 杯大冰美`

const cupsOf = (usd: number, look: Look): number => (usd * look.rate) / CUP_PRICE

/** 這週的額度夠不夠，用一句話說完。 */
export const fuelWords = (week: Week, now: number): string => {
  const pace = paceOf(week, now)
  const refill = Date.parse(week.resetsAt ?? '')
  const refills = Number.isNaN(refill) ? '重置時' : when(refill, now)

  if (week.percentUsed >= 100) {
    return `這週的額度用完了，${refills} 會補滿。`
  }

  if (pace?.runsOutAt !== undefined) {
    return `照這個速度，${when(pace.runsOutAt, now)} 就會用完，先挑重要的做。`
  }

  if (pace?.level === 'fast' || pace?.level === 'risky') {
    return `用得比平常快一點，${refills} 會補滿。`
  }

  return `很夠用，放心用。${refills} 會補滿。`
}

/** 現在在做什麼。 */
const statusWords = ({ mood, now }: Scene): string => {
  const team = mood.helpers > 0 ? `，${mood.helpers} 個小幫手一起` : ''

  return {
    idle: now.tasks.length === 0 ? '跟 Claude 說句話，踢踢就開工' : '在桌前待命，等你下一件事',
    sleep: '沒事做，先休息一下',
    think: `正在想怎麼做${team}`,
    work: `正在${mood.note}${team}`,
    wait: '等你回覆，回對話看一下',
    done: '收工了，這件事做完了',
    oops: '這次沒跑完',
  }[mood.kind]
}

const stat = ({ Box, Text }: Ui, name: string, value: string, below: string) => (
  <Box flexDirection="column" width="50%">
    <Text size="caption" dimColor>
      {name}
    </Text>
    <Text size="title" weight="bold" tabular>
      {value}
    </Text>
    <Text size="caption" dimColor>
      {below}
    </Text>
  </Box>
)

/** 新內容和重讀前文，全站同一組顏色。 */
const FRESH = COLORS.CORAL
const REREAD = '#93a1b3'

/** 一條用量：前段是新內容，後段是重讀前文。 */
const split = (ui: Ui, scene: Scene, fresh: number, tokens: number, most: number, height: number) =>
  strip(
    ui,
    scene,
    [
      { share: fresh / Math.max(1, most), color: FRESH },
      { share: (tokens - fresh) / Math.max(1, most), color: REREAD },
    ],
    `新內容 ${count(fresh)}，重讀前文 ${count(tokens - fresh)} token`,
    height,
  )

const legend = ({ Box, Text }: Ui, fresh: number, tokens: number) => (
  <Box gap="md" flexWrap="wrap">
    {(
      [
        ['新內容', fresh, FRESH],
        ['重讀前文', tokens - fresh, REREAD],
      ] as const
    ).map(([name, n, color]) => (
      <Box gap={0.5}>
        <Text size="caption" color={color}>
          ●
        </Text>
        <Text size="caption" tabular>
          {name} {count(n)}
        </Text>
      </Box>
    ))}
  </Box>
)

const tokensIn = (task: Task): number => tokensOf(spendOfTask(task))

/** 現在走到哪個階段：第 3 階段，共 7 個。 */
const whereNow = ({ now }: Scene): string | undefined => {
  const task = now.tasks.at(-1)
  const { plan } = now

  return plan !== undefined && plan.taskId === task?.id && task.runningSince !== null
    ? `第 ${plan.at + 1}／${plan.items.length} 階段：${plan.items[plan.at] ?? ''}`
    : undefined
}

/** 最上面：在工作台忙的畫面，和這件事用了多少。 */
const trip = (ui: Ui, scene: Scene) => {
  const { Box, Button, Text } = ui
  const { Svg, look, mood, now } = scene
  const task = now.tasks.at(-1)
  const all = add(now.tasks.map(one => totalOf(one, look)))
  const last = task && totalOf(task, look)
  const words = statusWords(scene)
  const stage = whereNow(scene)

  return (
    <Box flexDirection="column" gap="sm">
      {Svg !== undefined &&
        // 替代文字不寫正在做什麼：底下已經有字，而且文字一變，app 就會把整張圖重載。
        roomy(
          ui,
          scene,
          250 / 600,
          <Svg source={office(sceneOf(mood.kind), phaseOf(scene.at))} alt="踢踢的工作台" />,
        )}
      <Box flexDirection="column" gap={0.25}>
        <Text size="heading" weight="semibold" {...(mood.kind === 'wait' && { color: COLORS.HOT })}>
          {words}
        </Text>
        {stage !== undefined && (
          <Text size="footnote" dimColor wrap="truncate-end">
            {stage}
          </Text>
        )}
      </Box>
      {last !== undefined && (
        <Box gap="sm">
          {stat(ui, '這件事用了', `${count(last.tokens)}`, `token · ${money(last.usd, look)}`)}
          {stat(ui, '整個對話', `${count(all.tokens)}`, `token · ${money(all.usd, look)}`)}
        </Box>
      )}
      {task !== undefined && isHeavy(task, look) && (
        <Text size="footnote" color={COLORS.HOT}>
          這件事已經用掉一週額度的 {percent(weekFraction(task, look))}。
          {task.runningSince !== null && '方向不對的話，現在停最省。'}
        </Text>
      )}
      {last !== undefined && (
        <Box>
          <Button key="details" label="看每個階段用了多少" onPress={() => scene.show('talk')} />
        </Box>
      )}
      {now.note !== '' && (
        <Text size="caption" color="warning">
          {now.note}
        </Text>
      )}
    </Box>
  )
}

/** 別的對話在做什麼的短句。 */
const doing = (row: LiveRow): string =>
  ({
    wait: '等你回覆',
    think: '正在想怎麼做',
    work: `正在${row.note}`,
    done: '做完了',
    oops: '沒跑完',
    idle: '待命',
    sleep: '休息',
  })[row.kind]

/** 一隻看全部：別的對話現在的樣子，等你的排最前面。 */
const crowd = (ui: Ui, scene: Scene) => {
  const { Box, Button, Text } = ui
  const { look, others } = scene

  if (others.length === 0) {
    return undefined
  }

  const waiting = others.filter(row => row.kind === 'wait').length

  return card(
    ui,
    <Box justifyContent="space-between">
      <Text weight="semibold">其他對話</Text>
      <Text size="caption" {...(waiting > 0 ? { color: COLORS.HOT } : { dimColor: true })}>
        {waiting > 0 ? `${waiting} 個在等你` : `${others.length} 個`}
      </Text>
    </Box>,
    others.slice(0, 8).map(row => (
      <Box key={`live-row-${row.id}`} gap="sm" alignItems="center">
        {framed(ui, scene, {
        source: badge(filmOf({ ...row, left: undefined })),
        alt: doing(row),
        width: 40,
        height: 40,
      })}
        <Box flexDirection="column" flexGrow={1} flexShrink={1}>
          <Button
            key={`live-${row.id}`}
            plain
            hover={{ underline: true }}
            label={fit(row.title, Math.max(12, scene.columns - 20))}
            onPress={() => scene.viewRow({ ids: [row.id], title: row.title })}
          />
          <Text
            size="caption"
            wrap="truncate-end"
            {...(row.kind === 'wait' ? { color: COLORS.HOT } : { dimColor: true })}
          >
            {doing(row)} · {row.folder}
          </Text>
          {isHeavy(row.task, look) && (
            <Text size="caption" color={COLORS.HOT}>
              這件事用掉一週的 {percent(weekFraction(row.task, look))}
            </Text>
          )}
        </Box>
        <Text size="footnote" tabular>
          {count(tokensIn(row.task))}
        </Text>
      </Box>
    )),
  )
}

/** 額度錶：這週的額度還剩多少。 */
const fuel = (ui: Ui, scene: Scene) => {
  const { Box, Text } = ui
  const { week, at } = scene

  if (week === undefined) {
    return undefined
  }

  const left = Math.max(0, 100 - week.percentUsed)

  return card(
    ui,
    <Box gap="md" alignItems="center">
      {framed(ui, scene, {
        source: entrance(scene, isNew => fuelGauge(left / 100, isNew)),
        alt: `額度錶：本週額度還剩 ${left}%`,
        width: 148,
        height: 85,
      })}
      <Box flexDirection="column" flexShrink={1} gap={0.25}>
        <Text size="caption" dimColor>
          這週的 Claude 額度
        </Text>
        <Text size="title" weight="bold" tabular>
          還剩 {left}%
        </Text>
        <Text size="footnote">{fuelWords(week, at)}</Text>
      </Box>
    </Box>,
  )
}

/** 今天用了多少，等於幾杯大冰美。 */
const coffee = (ui: Ui, scene: Scene, past: Past) => {
  const { Box, Text } = ui
  const { look } = scene
  const cups = cupsOf(past.today.usd, look)
  const shown = Math.max(1, Math.min(5, Math.ceil(cups)))

  return card(
    ui,
    <Box justifyContent="space-between" alignItems="center" gap="sm">
      <Box flexDirection="column" gap={0.25} flexShrink={0}>
        <Text size="caption" dimColor>
          今天一共
        </Text>
        <Text size="title" weight="bold" tabular>
          {count(past.today.tokens)}
        </Text>
        <Text size="footnote">
          token · {money(past.today.usd, look)}
        </Text>
        <Text size="footnote">{inCoffee(cups)}</Text>
      </Box>
      {framed(ui, scene, {
        source: entrance(scene, isNew => coffeeCups(cups, isNew)),
        alt: inCoffee(cups),
        width: shown * 42,
        height: 59,
      })}
    </Box>,
    <Text size="caption" dimColor>
      一杯大冰美算 {CUP_PRICE} 元。
    </Text>,
  )
}

/** 額度快用完時，給一個省著用的建議。 */
export const tipOf = (week: Week | undefined): string | undefined =>
  week !== undefined && week.percentUsed >= 80 && week.percentUsed < 100
    ? '額度快見底了。簡單的事換成 Sonnet 或 Haiku 來做，可以用比較久。'
    : undefined

/** 對話太長，而且手上沒事在跑：可以整理。 */
const canTidy = ({ now, context }: Scene): boolean =>
  isLong(context.tokens) && now.tasks.at(-1)?.runningSince == null

const tidyButton = ({ Box, Button, Text }: Ui, scene: Scene) => (
  <Box flexDirection="column" gap="xs">
    <Box>
      {scene.isTidying ? (
        <Text size="footnote">正在整理，大概要一兩分鐘…</Text>
      ) : (
        <Button key="tidy" label="整理這個對話" onPress={scene.tidy} />
      )}
    </Box>
    <Text size="caption" dimColor>
      Claude 會把前面濃縮成摘要再接著做，細節可能會少一點。整理本身也會用一次額度。
    </Text>
  </Box>
)

/** 首頁：對話太長時，在兩件事中間提醒。 */
const tooLong = (ui: Ui, scene: Scene) =>
  canTidy(scene) || scene.isTidying
    ? card(
        ui,
        <ui.Text weight="semibold">這個對話很長了</ui.Text>,
        <ui.Text size="footnote">
          裝了 {count(scene.context.tokens ?? 0)} token，之後每走一步都要重讀這麼多。換話題就開新對話；要接著做，先整理一下。
        </ui.Text>,
        tidyButton(ui, scene),
      )
    : undefined

const estimateNote = ({ Text }: Ui, look: Look) => (
  <Text size="caption" dimColor>
    {look.basis === 'plan'
      ? '金額是把月費照用量分攤的估計，不會另外收費。'
      : look.isPaygo === true
        ? '金額照官方 API 定價估算，實際以帳單為準。'
        : '金額照官方 API 定價估算，用訂閱方案不會另外收費。'}
  </Text>
)

const expertButton = ({ Box, Button }: Ui, scene: Scene) => (
  <Box>
    <Button key="mode" label="看完整數據" onPress={() => scene.choose({ isExpert: true })} />
  </Box>
)

const PAYERS: readonly Option<PlanId | 'api'>[] = [
  ...PLAN_IDS.map(plan => [plan, PLANS[plan].name] as const),
  ['api', 'API 付費'],
]

/** 怎麼付錢給 Claude：訂閱哪個方案，或照 API 用量付。 */
const payerPicker = (ui: Ui, scene: Scene, held: PlanId | 'api' | '') =>
  picker<PlanId | 'api' | ''>(ui, 'plan', PAYERS, held, payer => {
    if (payer === 'api') {
      scene.choose({ isPaygo: true, basis: 'api' })
    } else if (payer !== '') {
      scene.choose({ plan: payer, isPaygo: false, ...(scene.look.isPaygo === true && { basis: 'plan' }) })
    }
  })

/** 第一次打開：先問方案，不然金額會差好幾倍。 */
const welcome = (ui: Ui, scene: Scene) =>
  card(
    ui,
    <ui.Text weight="semibold">先選你的 Claude 方案</ui.Text>,
    payerPicker(ui, scene, ''),
    <ui.Text size="caption" dimColor>
      選了金額和額度才會準，之後可以在「設定」改。用量只存在這台電腦，不會上傳。
    </ui.Text>,
  )

const homeTab = (ui: Ui, scene: Scene) => {
  const { Box, Text } = ui
  const { past, look, week } = scene
  const tip = tipOf(week)

  return (
    <Box flexDirection="column" gap="md">
      {trip(ui, scene)}
      {look.hasPlan === false && welcome(ui, scene)}
      {tooLong(ui, scene)}
      {crowd(ui, scene)}
      {fuel(ui, scene)}
      {past !== null && past.problem === undefined && coffee(ui, scene, past)}
      {tip !== undefined && card(ui, <Text size="footnote">{tip}</Text>)}
      {estimateNote(ui, look)}
    </Box>
  )
}

// ---- 本週 ----

/** 同樣的用量放進各方案，夠不夠用。估算有一成左右的誤差，一成內就說剛好用滿。 */
const fitWords = (there: number): string =>
  there > 1.1 ? '不夠用' : there > 0.9 ? '剛好用滿' : there > 0.7 ? '有點緊' : '夠用'

const planFit = (ui: Ui, scene: Scene, share: number, basis: string) => {
  const { Box, Text } = ui
  const { look } = scene

  return card(
    ui,
    <Text weight="semibold">換方案的話，夠用嗎？</Text>,
    PLAN_IDS.map(plan => {
      const there = shareOn(share, look, plan)
      const color = there > 1.1 ? COLORS.HOT : there > 0.7 ? COLORS.WARM : COLORS.GOOD
      const words = fitWords(there)

      return (
        <Box key={`fit-${plan}`} flexDirection="column" gap={0.25}>
          <Box justifyContent="space-between">
            <Text size="footnote">
              {PLANS[plan].name}
              {plan === look.plan && look.isPaygo !== true && '（目前）'}
            </Text>
            <Text size="footnote" color={color}>
              {words} · 用掉 {percent(there)}
            </Text>
          </Box>
          {strip(ui, scene, [{ share: Math.min(1, there), color }], `${PLANS[plan].name} ${percent(there)}`)}
        </Box>
      )
    }),
    <Text size="caption" dimColor>
      用{basis}的用量估算，只看每週額度。
    </Text>,
  )
}

const weekRow = (ui: Ui, scene: Scene, row: WeekRow, whole: number, most: number) => {
  const { Box, Button, Text } = ui
  const { look } = scene

  return (
    <Box key={`week-${row.ids[0]}`} flexDirection="column" gap={0.25}>
      <Box justifyContent="space-between" gap="sm">
        <Button
          key={`past-${row.ids[0]}`}
          plain
          hover={{ underline: true }}
          label={`${fit(row.title, Math.max(12, scene.columns - 15))} ›`}
          onPress={() => scene.viewRow(row)}
        />
        <Text weight="semibold" tabular>
          {count(row.tokens)}
        </Text>
      </Box>
      {split(ui, scene, row.fresh, row.tokens, most, 6)}
      <Box justifyContent="space-between" gap="sm">
        <Text size="caption" dimColor wrap="truncate-end">
          {row.ids.length > 1 ? `跑了 ${row.ids.length} 次` : `${row.count} 件事`} · {row.folder}
        </Text>
        <Text size="caption" dimColor tabular>
          佔{look.weeksAgo > 0 ? '那週' : '本週'} {percent(row.tokens / Math.max(1, whole))} · {money(row.usd, look)}
        </Text>
      </Box>
    </Box>
  )
}

/** 小幫手用到這個比例，才值得提醒換模型；省不到這麼多也不提。 */
const HEAVY = 0.25
const WORTH = 0.1

/** 換模型的建議：真的省得到才說。 */
export const helperTip = ({ total, helpers, saving }: ThisWeek): string | undefined => {
  const whole = Math.max(total.share, 1e-9)

  return helpers.share / whole >= HEAVY && saving / whole >= WORTH
    ? `派工時加一句「小幫手用 Sonnet」，同樣的份量可以少用約 ${percent(saving / whole)}。需要判斷的難題再留給 Opus。`
    : undefined
}

/** 用量花在哪：你和 Claude 的對話，還是它派出去的小幫手。 */
const whoSpent = (ui: Ui, scene: Scene, week: ThisWeek) => {
  const { Box, Text } = ui
  const { look } = scene
  const { total, helpers } = week
  const whole = Math.max(total.share, 1e-9)
  const tip = helperTip(week)

  if (helpers.tokens === 0) {
    return undefined
  }

  return card(
    ui,
    <Text weight="semibold">用量花在哪</Text>,
    (
      [
        ['Claude 本人', total.share - helpers.share, total.usd - helpers.usd],
        ['派出去的小幫手', helpers.share, helpers.usd],
      ] as const
    ).map(([name, share, usd]) => (
      <Box key={`who-${name}`} flexDirection="column" gap={0.25}>
        <Box justifyContent="space-between">
          <Text size="footnote">{name}</Text>
          <Text size="footnote" tabular>
            {percent(share / whole)} · {money(usd, look)}
          </Text>
        </Box>
        {strip(ui, scene, [{ share: share / whole, color: FRESH }], `${name} ${percent(share / whole)}`)}
      </Box>
    )),
    tip !== undefined && <Text size="caption">{tip}</Text>,
  )
}

/** 存檔看 30 天，所以最多翻到三週前。 */
const WEEKS: readonly Option<'0' | '1' | '2' | '3'>[] = [
  ['0', '這週'],
  ['1', '上週'],
  ['2', '兩週前'],
  ['3', '三週前'],
]

/** 差不到這麼多就當作一樣。 */
const EVEN = 0.05

/** 跟前一週比：這一週還沒過完，就比到同一個時候。 */
export const compared = (tokens: number, before: number | undefined, isPast: boolean): string | undefined => {
  if (before === undefined || before === 0) {
    return undefined
  }

  const then = isPast ? '前一週' : '上週這個時候'
  const times = tokens / before

  return Math.abs(times - 1) < EVEN
    ? `跟${then}差不多`
    : times >= 2
      ? `是${then}的 ${times < 10 ? times.toFixed(1) : Math.round(times)} 倍`
      : `比${then}${times > 1 ? '多' : '少'} ${percent(Math.abs(times - 1))}`
}

/** 一次最多列這麼多，其餘合成一句。 */
const MOST_ROWS = 40

/** 本週（可以翻到前幾週）：總量、跟帳號對帳、每天、每個對話。 */
const weekTab = (ui: Ui, scene: Scene) => {
  const { Box, Button, Text } = ui
  const { past, look, importing, Svg, week, at } = scene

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

  const { total, rows, since, until, isSinceReset, weeksAgo, before } = past.thisWeek
  const isPast = weeksAgo > 0
  const change = compared(total.tokens, before, isPast)
  const sorted = look.sort === 'cost' ? rows : [...rows].sort((a, b) => b.at - a.at)
  const rest = sorted.slice(MOST_ROWS)
  const most = Math.max(...rows.map(row => row.tokens), 1)
  const elsewhere = week === undefined ? 0 : week.percentUsed / 100 - total.share
  const last = isPast ? past.thisWeek.days : past.days.slice(-7)

  return (
    <Box flexDirection="column" gap="md">
      {picker(ui, 'week', WEEKS, String(look.weeksAgo) as '0', held => scene.showWeek(Number(held)))}
      <Box flexDirection="column" gap="xs">
        <Text size="caption" dimColor>
          {isPast
            ? `${clock(since, at)} 到 ${clock(until, at)}，所有對話`
            : `本週所有對話（${isSinceReset ? `${when(since, at)} 重置後` : '最近 7 天'}）`}
        </Text>
        <Text size="title" weight="bold" tabular>
          {count(total.tokens)} token
        </Text>
        {split(ui, scene, total.fresh, total.tokens, total.tokens, 11)}
        {legend(ui, total.fresh, total.tokens)}
        <Text size="footnote">
          {rows.length} 個對話 · {money(total.usd, look)} · {inCoffee(cupsOf(total.usd, look))}
        </Text>
        {change !== undefined && <Text size="footnote">{change}</Text>}
      </Box>
      {importing !== null && (
        <Text size="caption" color="warning">
          正在補齊漏記的用量 {importing.done}／{importing.total}，大的對話要一兩分鐘，補完數字會變多。
        </Text>
      )}
      {whoSpent(ui, scene, past.thisWeek)}
      {week !== undefined &&
        isSinceReset &&
        !isPast &&
        card(
          ui,
          <Text weight="semibold">帳號額度用在哪</Text>,
          strip(
            ui,
            scene,
            [
              { share: Math.min(total.share, week.percentUsed / 100), color: FRESH },
              { share: Math.max(0, elsewhere), color: COLORS.GRAY },
            ],
            `帳號本週已用 ${week.percentUsed}%`,
          ),
          <Text size="footnote">
            帳號已用 {week.percentUsed}%，
            {elsewhere > 0.01 ? `這台電腦記到約 ${percent(total.share)}` : '幾乎都是這台電腦用的'}
          </Text>,
          elsewhere > 0.01 && (
            <Text size="caption" dimColor>
              差的約 {percent(elsewhere)} 是其他裝置、網頁版，或估算誤差。
            </Text>
          ),
        )}
      {Svg !== undefined && (
        <Box flexDirection="column" gap="xs">
          <Box justifyContent="space-between">
            <Text weight="semibold">每天</Text>
            <Text size="caption" dimColor>
              最多 {count(Math.max(0, ...last.map(day => day.tokens)))} token
            </Text>
          </Box>
          {roomy(
            ui,
            scene,
            196 / 600,
            <Svg
              source={entrance(scene, isNew => dayBars(last, isNew, !isPast))}
              alt={`每天：${last.map(day => count(day.tokens)).join('、')} token`}
            />,
          )}
        </Box>
      )}
      <Box flexDirection="column" gap="md">
        <Text weight="semibold">每個對話</Text>
        {picker(ui, 'sort', [['cost', '用最多的'], ['recent', '最近的']], look.sort, sort =>
          scene.choose({ sort }),
        )}
        {rows.length === 0 && <Text dimColor>這一週沒有紀錄。</Text>}
        {sorted.slice(0, MOST_ROWS).map(row => weekRow(ui, scene, row, total.tokens, most))}
        {rest.length > 0 && (
          <Text size="caption" dimColor>
            另外 {rest.length} 個對話，共 {count(add(rest).tokens)} token
          </Text>
        )}
      </Box>
      {isPast
        ? planFit(ui, scene, total.share, '這一週')
        : past.lastWeek !== undefined && past.lastWeek.share > total.share
          ? planFit(ui, scene, past.lastWeek.share, '上週整週')
          : planFit(ui, scene, past.week.share, '最近 7 天')}
      {importing === null && (
        <Box>
          <Button key="import" label="找回最近 30 天的舊對話" onPress={scene.importOld} />
        </Box>
      )}
      {estimateNote(ui, look)}
    </Box>
  )
}

// ---- 一個對話 ----

/** 一個階段：做到哪、走幾步、用了多少。 */
const stageRow = (
  ui: Ui,
  scene: Scene,
  stage: Stage,
  { index, whole, isCurrent }: { index: number; whole: number; isCurrent: boolean },
) => {
  const { Box, Text } = ui
  const tokens = tokensOf(stage.spend)

  return (
    <Box key={`stage-${index}`} gap="sm">
      {framed(ui, scene, {
        source: stageDot(index + 1, isCurrent),
        alt: isCurrent ? '進行中' : `第 ${index + 1} 段`,
        width: 24,
        height: 24,
      })}
      <Box flexDirection="column" flexGrow={1} flexShrink={1} gap={0.25}>
        <Box justifyContent="space-between" gap="sm">
          <Text size="footnote" weight={isCurrent ? 'semibold' : 'medium'}>
            {fit(stage.name, Math.max(12, scene.columns - 20))}
          </Text>
          <Text size="footnote" weight="semibold" tabular>
            {count(tokens)}
          </Text>
        </Box>
        {split(ui, scene, freshOf(stage.spend), tokens, whole, 5)}
        <Text size="caption" dimColor>
          {isCurrent && '進行中 · '}
          {stage.steps} 步 · 佔這件事 {percent(tokens / Math.max(1, whole))}
        </Text>
      </Box>
    </Box>
  )
}

/** 平常的這麼多倍以上，才值得說。 */
const UNUSUAL = 2

/** 展開一件事：每個階段各用多少。 */
const stagesOf = (ui: Ui, scene: Scene, raw: Task) => {
  const { Box, Text } = ui
  const { look, past } = scene
  const total = totalOf(raw, look)
  const stages = raw.stages ?? []
  const helpers = tokensOf(sum(Object.values(raw.agents)))
  const typical = past?.thisWeek.typical ?? 0
  const times = typical > 0 ? total.tokens / typical : 0
  const { plan } = scene.now
  const coming =
    raw.runningSince !== null && plan?.taskId === raw.id ? plan.items.slice(plan.at + 1) : []

  return (
    <Box flexDirection="column" gap="sm" paddingTop="xs" paddingBottom="xs">
      {legend(ui, total.fresh, total.tokens)}
      {stages.map((stage, index) =>
        stageRow(ui, scene, stage, {
          index,
          whole: total.tokens,
          isCurrent: raw.runningSince !== null && index === stages.length - 1,
        }),
      )}
      {coming.length > 0 && (
        <Text size="caption" dimColor>
          接下來：{coming.join('、')}
        </Text>
      )}
      {raw.stages?.length === 0 && (
        <Text size="caption" dimColor>
          對話紀錄已經不在，分不出階段。
        </Text>
      )}
      {(helpers > 0 || times >= UNUSUAL) && (
        <Text size="caption" dimColor>
          {helpers > 0 && `其中小幫手用了 ${count(helpers)} token。`}
          {times >= UNUSUAL && `這件事是你平常一件事的 ${times < 10 ? times.toFixed(1) : Math.round(times)} 倍。`}
        </Text>
      )}
    </Box>
  )
}

const MOST_TASKS = 50

const thing = (ui: Ui, scene: Scene, raw: Task, isOpen: boolean, most: number) => {
  const { Box, Button, Text } = ui
  const { look, at } = scene
  const total = totalOf(raw, look)
  const minutes = Math.round(raw.ms / 60_000)
  const spent =
    minutes < 1 ? '不到 1 分鐘' : minutes < 60 ? `${minutes} 分鐘` : `${(minutes / 60).toFixed(1)} 小時`
  const steps = (raw.stages ?? []).reduce((n, stage) => n + stage.steps, 0)

  return (
    <Box key={`thing-${raw.id}`} flexDirection="column" gap={0.25}>
      <Box justifyContent="space-between" gap="sm">
        <Button
          key={`task-${raw.id}`}
          plain
          hover={{ underline: true }}
          label={`${isOpen ? '▾' : '▸'} ${fit(raw.title, Math.max(12, scene.columns - 16))}`}
          onPress={() => scene.toggle(raw.id, isOpen)}
        />
        <Text weight="semibold" tabular>
          {count(total.tokens)}
        </Text>
      </Box>
      {split(ui, scene, total.fresh, total.tokens, most, 7)}
      <Box justifyContent="space-between" gap="sm">
        <Text size="caption" dimColor wrap="truncate-end">
          {when(raw.startedAt, at)} · {raw.runningSince === null ? `花 ${spent}` : '進行中'}
          {steps > 0 && ` · ${steps} 步`}
        </Text>
        <Text size="caption" dimColor tabular>
          {money(total.usd, look)}
        </Text>
      </Box>
      {isOpen && stagesOf(ui, scene, raw)}
    </Box>
  )
}

/** 這個對話現在有多滿：每走一步，至少要重讀這麼多。 */
const fullness = (ui: Ui, scene: Scene) => {
  const { Text } = ui
  const { context } = scene

  if (context.tokens === undefined || context.window <= 1) {
    return undefined
  }

  const share = context.tokens / context.window
  const isCrowded = isLong(context.tokens)

  return card(
    ui,
    <Text weight="semibold">這個對話有多長</Text>,
    strip(
      ui,
      scene,
      [{ share: Math.min(1, share), color: isCrowded ? COLORS.WARM : COLORS.GOOD }],
      `裝了 ${percent(share)}`,
    ),
    <Text size="footnote">
      裝了 {count(context.tokens)}，上限 {count(context.window)} token
    </Text>,
    <Text size="caption" dimColor>
      Claude 每走一步，都要把這 {count(context.tokens)} 重讀一次
      {isCrowded ? '。換話題時開新對話，會省很多。' : '，單價比新內容低很多。'}
    </Text>,
    (canTidy(scene) || scene.isTidying) && tidyButton(ui, scene),
  )
}

/** 這個對話，或從本週點進來的那一個。 */
const oneConversation = (ui: Ui, scene: Scene, { title, tasks }: Viewed, isCurrent: boolean) => {
  const { Box, Button, Text } = ui
  const { look } = scene

  if (tasks.length === 0) {
    return <Text dimColor>跟 Claude 說句話，這裡就會開始記。</Text>
  }

  const newest = [...tasks].reverse()
  const most = Math.max(...tasks.map(tokensIn), 1)
  const openId = look.open ?? newest[0]?.id
  const all = add(tasks.map(task => totalOf(task, look)))

  return (
    <Box flexDirection="column" gap="md">
      {!isCurrent && (
        <Box>
          <Button key="back" label="‹ 返回" onPress={() => scene.show(look.tab)} />
        </Box>
      )}
      <Box flexDirection="column" gap="xs">
        <Text size="caption" dimColor maxLines={2}>
          {isCurrent ? '這個對話一共用了' : title}
        </Text>
        <Text size="title" weight="bold" tabular>
          {count(all.tokens)} token
        </Text>
        {split(ui, scene, all.fresh, all.tokens, all.tokens, 11)}
        {legend(ui, all.fresh, all.tokens)}
        <Text size="footnote">
          {look.isPaygo !== true && `佔一週額度 ${percent(all.share)} · `}
          {money(all.usd, look)} · {inCoffee(cupsOf(all.usd, look))}
        </Text>
      </Box>
      {isCurrent && fullness(ui, scene)}
      <Box flexDirection="column" gap="md">
        <Box justifyContent="space-between">
          <Text weight="semibold">每件事</Text>
          <Text size="caption" dimColor>
            {tasks.length} 件，點標題看階段
          </Text>
        </Box>
        {newest.slice(0, MOST_TASKS).map(task => thing(ui, scene, task, task.id === openId, most))}
        {newest.length > MOST_TASKS && (
          <Text size="caption" dimColor>
            只列最新 {MOST_TASKS} 件，合計是全部 {newest.length} 件。
          </Text>
        )}
      </Box>
      {isCurrent && scene.now.note !== '' && (
        <Text size="caption" color="warning">
          {scene.now.note}
        </Text>
      )}
      <Text size="caption" dimColor>
        新內容：Claude 寫的，和第一次讀進來的。重讀前文：每走一步都要把之前的對話再讀一次。
      </Text>
      {estimateNote(ui, look)}
    </Box>
  )
}

// ---- 設定 ----

export const SEATS: readonly Option<Look['seat']>[] = [
  ['band', '輸入框上方'],
  ['widget', '浮動小視窗'],
  ['off', '不出現'],
]

export const ALARMS: readonly Option<Look['alarm']>[] = [
  ['2', '每 2%'],
  ['5', '每 5%'],
  ['10', '每 10%'],
  ['off', '不提醒'],
]

export const alarmWords = ({ alarm }: Look): string =>
  alarm === 'off'
    ? '不會提醒，用量照樣會記。'
    : `一件事每多用掉一週額度的 ${alarm}%，就在畫面角落說一聲；你離開了才發系統通知。`

const setupTab = (ui: Ui, scene: Scene) => {
  const { Box, Text } = ui
  const { look } = scene
  const section = (title: string, control: unknown, note: string) => (
    <Box flexDirection="column" gap="xs">
      <Text weight="semibold">{title}</Text>
      {control as never}
      <Text size="caption" dimColor>
        {note}
      </Text>
    </Box>
  )

  return (
    <Box flexDirection="column" gap="lg">
      {section(
        '你的 Claude 方案',
        payerPicker(ui, scene, look.isPaygo === true ? 'api' : look.plan),
        look.isPaygo === true
          ? '金額照官方 API 定價算，沒有週額度。'
          : `選對方案，金額才會準。${correction(look) > 1 ? '額度大小已照你帳號的實際用量校正。' : ''}`,
      )}
      {section(
        '用什麼錢顯示',
        picker(ui, 'currency', [['twd', '台幣'], ['usd', '美元']], look.isTwd ? 'twd' : 'usd', held =>
          scene.choose({ isTwd: held === 'twd' }),
        ),
        `1 美元算 ${look.rate} 元台幣。`,
      )}
      {section(
        '踢踢待在哪',
        picker(ui, 'seat', SEATS, look.seat, seat => scene.choose({ seat })),
        look.seat === 'widget' ? '可以拖到聊天區角落或側邊欄。' : '隨時輸入 /tappy 打開這裡。',
      )}
      {section(
        '用很多時提醒我',
        picker(ui, 'alarm', ALARMS, look.alarm, alarm => scene.choose({ alarm })),
        alarmWords(look),
      )}
      {section(
        '想看更細？',
        expertButton(ui, scene),
        '四種 token 的明細、每個模型的單價、匯率和換算方式都在完整數據裡，隨時可以切回來。',
      )}
      <Text size="caption" dimColor>
        踢踢 {VERSION}。更新後要開新對話才會換成新版。
      </Text>
    </Box>
  )
}

const TABS: readonly Option<Look['tab']>[] = [
  ['now', '首頁'],
  ['talk', '這個對話'],
  ['past', '本週'],
  ['settings', '設定'],
]

export const drawSimple = (ui: Ui, scene: Scene) => {
  const { Box } = ui
  const { look, viewed } = scene

  return (
    <Box flexDirection="column" gap="md">
      {picker(ui, 'tab', TABS, look.tab, scene.show)}
      {look.tab === 'settings'
        ? setupTab(ui, scene)
        : viewed !== null
          ? oneConversation(ui, scene, viewed, false)
          : look.tab === 'now'
            ? homeTab(ui, scene)
            : look.tab === 'talk'
              ? oneConversation(ui, scene, { title: '', tasks: scene.now.tasks }, true)
              : weekTab(ui, scene)}
    </Box>
  )
}
