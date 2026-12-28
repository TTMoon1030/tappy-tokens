import type { Lang, LiveRow, Look, Past, PlanId, Stage, Task, ThisWeek, Viewed, WeekRow } from '../types'
import { isHeavy } from './alarm'
import { badge } from './badge'
import { clock, count, fit, money, percent, startOfDay } from './format'
import { add, totalOf } from './history'
import { capital, many, say, stored, storedTitle } from './lang'
import { paceOf } from './pace'
import type { Week } from './pace'
import type { Option, Scene, Ui } from './pane'
import { picker } from './pane'
import { PLANS, PLAN_IDS, correction, shareOn, weekFraction } from './plans'
import { filmOf } from './robot'
import { PLACES } from './places'
import { COLORS, CUP_DOLLARS, CUP_PRICE, coffeeCups, dayBars, fuelGauge, meterBar, stageDot } from './scenery'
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

const weekday = (day: number): string =>
  say(`週${'日一二三四五六'.charAt(day)}`, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day] ?? '')

/** 今天 14:20、明天 14:20、週四 14:20；一週以外寫日期。英文是小寫，放在開頭要用 capital。 */
export const when = (at: number, now: number): string => {
  const day = new Date(at)
  const time = `${String(day.getHours()).padStart(2, '0')}:${String(day.getMinutes()).padStart(2, '0')}`
  const away = Math.round((startOfDay(at) - startOfDay(now)) / 86_400_000)
  const near = { '-1': say('昨天', 'yesterday'), '0': say('今天', 'today'), '1': say('明天', 'tomorrow') }[String(away)]

  return `${near ?? (Math.abs(away) < 7 ? weekday(day.getDay()) : `${day.getMonth() + 1}/${day.getDate()}`)} ${time}`
}

/** 把金額講成大冰美。英文是小寫，放在開頭要用 capital。 */
export const inCoffee = (cups: number): string =>
  cups === 0
    ? say('還沒花到', 'nothing spent yet')
    : cups < 0.1
      ? say('不到一口大冰美', 'less than a sip of iced coffee')
      : say(`約 ${cupCount(cups)} 杯大冰美`, `about ${cupCount(cups)} iced ${cupCount(cups) === '1.0' ? 'coffee' : 'coffees'}`)

const cupCount = (cups: number): string => (cups < 10 ? cups.toFixed(1) : String(Math.round(cups)))

const cupsOf = (usd: number, look: Look): number => say((usd * look.rate) / CUP_PRICE, usd / CUP_DOLLARS)

/** 這週的額度夠不夠，用一句話說完。 */
export const fuelWords = (week: Week, now: number): string => {
  const pace = paceOf(week, now)
  const refill = Date.parse(week.resetsAt ?? '')
  const refills = Number.isNaN(refill) ? say('重置時', 'at the reset') : when(refill, now)

  if (week.percentUsed >= 100) {
    return say(`這週的額度用完了，${refills} 會補滿。`, `This week’s limit is used up. It refills ${refills}.`)
  }

  if (pace?.runsOutAt !== undefined) {
    const empty = when(pace.runsOutAt, now)

    return say(
      `照這個速度，${empty} 就會用完，先挑重要的做。`,
      `At this pace you’ll run out ${empty}. Do the important work first.`,
    )
  }

  if (pace?.level === 'fast' || pace?.level === 'risky') {
    return say(`用得比平常快一點，${refills} 會補滿。`, `Going a bit faster than usual. Refills ${refills}.`)
  }

  return say(`很夠用，放心用。${refills} 會補滿。`, `Plenty left, use it freely. Refills ${refills}.`)
}

/** 現在在做什麼。 */
const statusWords = ({ mood, now, look }: Scene): string => {
  const team = mood.helpers > 0 ? say(`，${mood.helpers} 個小幫手一起`, ` with ${many(mood.helpers, 'subagent')}`) : ''

  return {
    idle:
      now.tasks.length === 0
        ? say('跟 Claude 說句話，踢踢就開工', 'Say something to Claude and Tappy starts working')
        : PLACES[look.place].resting(),
    sleep: say('沒事做，先休息一下', 'Nothing to do, taking a break'),
    think: say(`正在想怎麼做${team}`, `Thinking${team}`),
    work: say(`正在${mood.note}${team}`, `${capital(stored(mood.note))}${team}`),
    wait: say('等你回覆，回對話看一下', 'Waiting for you. Check the chat.'),
    done: say('收工了，這件事做完了', 'All done with this task'),
    oops: say('這次沒跑完', 'This one stopped early'),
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
    say(
      `新內容 ${count(fresh)}，重讀前文 ${count(tokens - fresh)} token`,
      `New ${count(fresh)}, re-read ${count(tokens - fresh)} tokens`,
    ),
    height,
  )

const legend = ({ Box, Text }: Ui, fresh: number, tokens: number) => (
  <Box gap="md" flexWrap="wrap">
    {(
      [
        [say('新內容', 'New'), fresh, FRESH],
        [say('重讀前文', 'Re-read'), tokens - fresh, REREAD],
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

/** 數字後面的單位；英文一律用複數。 */
const tokenWord = (): string => say('token', 'tokens')

const tokensIn = (task: Task): number => tokensOf(spendOfTask(task))

/** 現在走到哪個階段：第 3 階段，共 7 個。 */
const whereNow = ({ now }: Scene): string | undefined => {
  const task = now.tasks.at(-1)
  const { plan } = now

  return plan !== undefined && plan.taskId === task?.id && task.runningSince !== null
    ? say(
        `第 ${plan.at + 1}／${plan.items.length} 階段：${plan.items[plan.at] ?? ''}`,
        `Stage ${plan.at + 1} of ${plan.items.length}: ${plan.items[plan.at] ?? ''}`,
      )
    : undefined
}

/**
 * 踢踢在牠的環境裡：兩張疊在一起，房間在後，踢踢在前。
 * 替代文字不寫正在做什麼：底下已經有字，而且文字一變，app 就會把整張圖重載。
 */
const tableau = (ui: Ui, scene: Scene, Svg: NonNullable<Scene['Svg']>) => {
  const { Box } = ui
  const { look, mood, at } = scene
  const place = PLACES[look.place]

  return roomy(
    ui,
    scene,
    250 / 600,
    <Box flexDirection="column">
      <Svg source={place.back(at)} alt={place.alt()} />
      <Box position="absolute" top={0} left={0} right={0} flexDirection="column">
        <Svg source={place.front(mood.kind)} alt={say('踢踢', 'Tappy')} />
      </Box>
    </Box>,
  )
}

/** 選踢踢的環境；底下直接放畫面，選了馬上看得到。 */
const places = (): readonly Option<Look['place']>[] => (['saucer', 'kitchen', 'office'] as const).map(id => [id, PLACES[id].name()])

/** 最上面：踢踢在忙的畫面，和這件事用了多少。 */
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
        tableau(ui, scene, Svg)}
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
          {stat(ui, say('這件事用了', 'This task'), `${count(last.tokens)}`, `${tokenWord()} · ${money(last.usd, look)}`)}
          {stat(ui, say('整個對話', 'This chat'), `${count(all.tokens)}`, `${tokenWord()} · ${money(all.usd, look)}`)}
        </Box>
      )}
      {task !== undefined && isHeavy(task, look) && (
        <Text size="footnote" color={COLORS.HOT}>
          {say(
            `這件事已經用掉一週額度的 ${percent(weekFraction(task, look))}。`,
            `This task has used ${percent(weekFraction(task, look))} of your weekly limit.`,
          )}
          {task.runningSince !== null &&
            say('方向不對的話，現在停最省。', ' If it’s going the wrong way, stopping now saves the most.')}
        </Text>
      )}
      {last !== undefined && (
        <Box>
          <Button key="details" label={say('看每個階段用了多少', 'See usage by stage')} onPress={() => scene.show('talk')} />
        </Box>
      )}
      {now.note !== '' && (
        <Text size="caption" color="warning">
          {storedTitle(now.note)}
        </Text>
      )}
    </Box>
  )
}

/** 別的對話在做什麼的短句。 */
const doing = (row: LiveRow): string =>
  ({
    wait: say('等你回覆', 'Waiting for you'),
    think: say('正在想怎麼做', 'Thinking'),
    work: say(`正在${row.note}`, capital(stored(row.note))),
    done: say('做完了', 'Done'),
    oops: say('沒跑完', 'Stopped early'),
    idle: say('待命', 'Ready'),
    sleep: say('休息', 'Resting'),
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
      <Text weight="semibold">{say('其他對話', 'Other chats')}</Text>
      <Text size="caption" {...(waiting > 0 ? { color: COLORS.HOT } : { dimColor: true })}>
        {waiting > 0
          ? say(`${waiting} 個在等你`, `${waiting} waiting for you`)
          : say(`${others.length} 個`, many(others.length, 'chat'))}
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
            label={fit(storedTitle(row.title), Math.max(12, scene.columns - say(20, 15)))}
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
              {say(
                `這件事用掉一週的 ${percent(weekFraction(row.task, look))}`,
                `This task: ${percent(weekFraction(row.task, look))} of weekly limit`,
              )}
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

  // 面板窄的時候並排，字會被擠成一直條，所以改成上下排。
  const isNarrow = scene.columns < 44
  const left = Math.max(0, 100 - week.percentUsed)

  return card(
    ui,
    <Box
      gap={isNarrow ? 'xs' : 'md'}
      flexDirection={isNarrow ? 'column' : 'row'}
      alignItems={isNarrow ? 'flex-start' : 'center'}
    >
      {framed(ui, scene, {
        source: entrance(scene, isNew => fuelGauge(left / 100, isNew)),
        alt: say(`額度錶：本週額度還剩 ${left}%`, `Gauge: ${left}% of this week’s limit left`),
        width: 148,
        height: 85,
      })}
      <Box flexDirection="column" flexShrink={1} gap={0.25}>
        <Text size="caption" dimColor>
          {say('這週的 Claude 額度', 'Claude limit this week')}
        </Text>
        <Text size="title" weight="bold" tabular>
          {say(`還剩 ${left}%`, `${left}% left`)}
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
          {say('今天一共', 'Today')}
        </Text>
        <Text size="title" weight="bold" tabular>
          {count(past.today.tokens)}
        </Text>
        <Text size="footnote">
          {tokenWord()} · {money(past.today.usd, look)}
        </Text>
        <Text size="footnote">{capital(inCoffee(cups))}</Text>
      </Box>
      {framed(ui, scene, {
        source: entrance(scene, isNew => coffeeCups(cups, isNew)),
        alt: capital(inCoffee(cups)),
        width: shown * 42,
        height: 59,
      })}
    </Box>,
    <Text size="caption" dimColor>
      {say(`一杯大冰美算 ${CUP_PRICE} 元。`, `One iced coffee counts as US$${CUP_DOLLARS}.`)}
    </Text>,
  )
}

/** 額度快用完時，給一個省著用的建議。 */
export const tipOf = (week: Week | undefined): string | undefined =>
  week !== undefined && week.percentUsed >= 80 && week.percentUsed < 100
    ? say(
        '額度快見底了。簡單的事換成 Sonnet 或 Haiku 來做，可以用比較久。',
        'Your limit is almost used up. Switch simple tasks to Sonnet or Haiku to make it last longer.',
      )
    : undefined

/** 對話太長，而且手上沒事在跑：可以整理。 */
const canTidy = ({ now, context }: Scene): boolean =>
  isLong(context.tokens) && now.tasks.at(-1)?.runningSince == null

const tidyButton = ({ Box, Button, Text }: Ui, scene: Scene) => (
  <Box flexDirection="column" gap="xs">
    <Box>
      {scene.isTidying ? (
        <Text size="footnote">{say('正在整理，大概要一兩分鐘…', 'Compacting. This takes a minute or two…')}</Text>
      ) : (
        <Button key="tidy" label={say('整理這個對話', 'Compact this chat')} onPress={scene.tidy} />
      )}
    </Box>
    <Text size="caption" dimColor>
      {say(
        'Claude 會把前面濃縮成摘要再接著做，細節可能會少一點。整理本身也會用一次額度。',
        'Claude sums up everything so far and carries on. Some detail may be lost, and compacting itself uses some of your limit.',
      )}
    </Text>
  </Box>
)

/** 硬碟上的踢踢已經是新版，這個對話還在跑舊的。 */
export const newVersion = (ui: Ui, { renewal, reload }: Scene) =>
  renewal !== null &&
  card(
    ui,
    <ui.Text weight="semibold">{say(`踢踢有新版 ${renewal}`, `Tappy ${renewal} is ready`)}</ui.Text>,
    <ui.Text size="footnote">
      {say(
        `這個對話還在用 ${VERSION}。按一下會把指令填進輸入框，按 Enter 就換好，對話不會中斷。`,
        `This chat still runs ${VERSION}. Press the button to put the command in the prompt box, then Enter. Your chat carries on.`,
      )}
    </ui.Text>,
    <ui.Button key="renew" variant="primary" label={say('換成新版', 'Switch to the new version')} onPress={reload} />,
  )

/** 首頁：對話太長時，在兩件事中間提醒。 */
const tooLong = (ui: Ui, scene: Scene) =>
  canTidy(scene) || scene.isTidying
    ? card(
        ui,
        <ui.Text weight="semibold">{say('這個對話很長了', 'This chat is very long')}</ui.Text>,
        <ui.Text size="footnote">
          {say(
            `裝了 ${count(scene.context.tokens ?? 0)} token，之後每走一步都要重讀這麼多。換話題就開新對話；要接著做，先整理一下。`,
            `It holds ${count(scene.context.tokens ?? 0)} tokens, and every step re-reads all of it. New topic? Start a new chat. Carrying on? Compact it first.`,
          )}
        </ui.Text>,
        tidyButton(ui, scene),
      )
    : undefined

const estimateNote = ({ Text }: Ui, look: Look) => (
  <Text size="caption" dimColor>
    {look.basis === 'plan'
      ? say('金額是把月費照用量分攤的估計，不會另外收費。', 'Amounts are estimates: your monthly fee split by usage. You aren’t charged extra.')
      : look.isPaygo === true
        ? say('金額照官方 API 定價估算，實際以帳單為準。', 'Amounts are estimates at official API prices. Your bill has the actual cost.')
        : say('金額照官方 API 定價估算，用訂閱方案不會另外收費。', 'Amounts are estimates at official API prices. On a subscription plan you aren’t charged extra.')}
  </Text>
)

const expertButton = ({ Box, Button }: Ui, scene: Scene) => (
  <Box>
    <Button key="mode" label={say('看完整數據', 'Full data')} onPress={() => scene.choose({ isExpert: true })} />
  </Box>
)

const payers = (): readonly Option<PlanId | 'api'>[] => [
  ...PLAN_IDS.map(plan => [plan, PLANS[plan].name] as const),
  ['api', say('API 付費', 'API')],
]

/** 怎麼付錢給 Claude：訂閱哪個方案，或照 API 用量付。 */
const payerPicker = (ui: Ui, scene: Scene, held: PlanId | 'api' | '') =>
  picker<PlanId | 'api' | ''>(ui, 'plan', payers(), held, payer => {
    if (payer === 'api') {
      scene.choose({ isPaygo: true, basis: 'api' })
    } else if (payer !== '') {
      scene.choose({ plan: payer, isPaygo: false, ...(scene.look.isPaygo === true && { basis: 'plan' }) })
    }
  })

const LANGS: readonly Option<Lang>[] = [
  ['zh', '繁體中文'],
  ['en', 'English'],
]

/** 選語言。還沒選過方案的是第一次用，幣別先跟著語言走；之後各改各的。 */
export const langPicker = (ui: Ui, scene: Scene) =>
  picker(ui, 'lang', LANGS, scene.look.lang, lang =>
    scene.choose({ lang, ...(scene.look.hasPlan === false && { isTwd: lang === 'zh' }) }),
  )

/** 踢踢可以縮到多小、放到多大（百分比），按一下變多少。 */
export const SMALLEST = 50
export const LARGEST = 250
const SIZE_STEP = 10

const sizes = (): readonly Option<string>[] => [
  ['70', say('小', 'Small')],
  ['100', say('中', 'Medium')],
  ['150', say('大', 'Large')],
  ['200', say('特大', 'Huge')],
]

/** 調踢踢的大小：先選個大概，再用 − + 微調；輸入框上方那顆會馬上跟著變。 */
export const sizePicker = (ui: Ui, scene: Scene) => {
  const { Box, Button, Text } = ui
  const { size } = scene.look
  const resize = (to: number) => scene.choose({ size: Math.min(LARGEST, Math.max(SMALLEST, to)) })

  return (
    <Box flexDirection="column" gap="xs">
      {picker(ui, 'size', sizes(), String(size), held => resize(Number(held)))}
      <Box gap="sm" alignItems="center">
        <Button key="size-less" label="−" onPress={() => resize(size - SIZE_STEP)} />
        <Text tabular weight="semibold">
          {`${size}%`}
        </Text>
        <Button key="size-more" label="+" onPress={() => resize(size + SIZE_STEP)} />
      </Box>
    </Box>
  )
}

export const sizeNote = (): string =>
  say(
    `圖和旁邊的字一起變，從 ${SMALLEST}% 到 ${LARGEST}%。看著踢踢調，按了馬上變。`,
    `The picture and the text next to it change together, from ${SMALLEST}% to ${LARGEST}%. Watch Tappy while you press.`,
  )

/** 第一次打開：先問方案，不然金額會差好幾倍。 */
const welcome = (ui: Ui, scene: Scene) =>
  card(
    ui,
    langPicker(ui, scene),
    <ui.Text weight="semibold">{say('先選你的 Claude 方案', 'Pick your Claude plan')}</ui.Text>,
    payerPicker(ui, scene, ''),
    <ui.Text size="caption" dimColor>
      {say(
        '選了金額和額度才會準，之後可以在「設定」改。用量只存在這台電腦，不會上傳。',
        'Amounts and limits depend on it. You can change it later in Settings. Usage stays on this computer and is never uploaded.',
      )}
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
      {newVersion(ui, scene)}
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
  there > 1.1
    ? say('不夠用', 'Not enough')
    : there > 0.9
      ? say('剛好用滿', 'Just enough')
      : there > 0.7
        ? say('有點緊', 'A bit tight')
        : say('夠用', 'Enough')

const planFit = (ui: Ui, scene: Scene, share: number, basis: string) => {
  const { Box, Text } = ui
  const { look } = scene

  return card(
    ui,
    <Text weight="semibold">{say('換方案的話，夠用嗎？', 'Would another plan do?')}</Text>,
    PLAN_IDS.map(plan => {
      const there = shareOn(share, look, plan)
      const color = there > 1.1 ? COLORS.HOT : there > 0.7 ? COLORS.WARM : COLORS.GOOD
      const words = fitWords(there)

      return (
        <Box key={`fit-${plan}`} flexDirection="column" gap={0.25}>
          <Box justifyContent="space-between">
            <Text size="footnote">
              {PLANS[plan].name}
              {plan === look.plan && look.isPaygo !== true && say('（目前）', ' (current)')}
            </Text>
            <Text size="footnote" color={color}>
              {words} · {say(`用掉 ${percent(there)}`, percent(there))}
            </Text>
          </Box>
          {strip(ui, scene, [{ share: Math.min(1, there), color }], `${PLANS[plan].name} ${percent(there)}`)}
        </Box>
      )
    }),
    <Text size="caption" dimColor>
      {say(`用${basis}的用量估算，只看每週額度。`, `Share of each plan’s weekly limit, estimated from ${basis}.`)}
    </Text>,
  )
}

const weekRow = (ui: Ui, scene: Scene, row: WeekRow, whole: number, most: number) => {
  const { Box, Button, Text } = ui
  const { look } = scene
  const share = percent(row.tokens / Math.max(1, whole))

  return (
    <Box key={`week-${row.ids[0]}`} flexDirection="column" gap={0.25}>
      <Box justifyContent="space-between" gap="sm">
        <Button
          key={`past-${row.ids[0]}`}
          plain
          hover={{ underline: true }}
          label={`${fit(storedTitle(row.title), Math.max(12, scene.columns - say(15, 10)))} ›`}
          onPress={() => scene.viewRow(row)}
        />
        <Text weight="semibold" tabular>
          {count(row.tokens)}
        </Text>
      </Box>
      {split(ui, scene, row.fresh, row.tokens, most, 6)}
      <Box justifyContent="space-between" gap="sm">
        <Text size="caption" dimColor wrap="truncate-end">
          {row.ids.length > 1
            ? say(`跑了 ${row.ids.length} 次`, many(row.ids.length, 'run'))
            : say(`${row.count} 件事`, many(row.count, 'task'))}{' '}
          · {row.folder}
        </Text>
        <Text size="caption" dimColor tabular>
          {say(`佔${look.weeksAgo > 0 ? '那週' : '本週'} ${share}`, `${share} of week`)} · {money(row.usd, look)}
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
    ? say(
        `派工時加一句「小幫手用 Sonnet」，同樣的份量可以少用約 ${percent(saving / whole)}。需要判斷的難題再留給 Opus。`,
        `When you hand out work, add “use Sonnet for subagents”. The same work would use about ${percent(saving / whole)} less. Keep the hard judgment calls on Opus.`,
      )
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
    <Text weight="semibold">{say('用量花在哪', 'Where usage went')}</Text>,
    (
      [
        [say('Claude 本人', 'Claude itself'), total.share - helpers.share, total.usd - helpers.usd],
        [say('派出去的小幫手', 'Subagents'), helpers.share, helpers.usd],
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
const weeks = (): readonly Option<'0' | '1' | '2' | '3'>[] => [
  ['0', say('這週', 'This week')],
  ['1', say('上週', 'Last week')],
  ['2', say('兩週前', '2 weeks ago')],
  ['3', say('三週前', '3 weeks ago')],
]

/** 差不到這麼多就當作一樣。 */
const EVEN = 0.05

/** 2.34 → 2.3；23.4 → 23。 */
const timesOf = (times: number): string => (times < 10 ? times.toFixed(1) : String(Math.round(times)))

/** 跟前一週比：這一週還沒過完，就比到同一個時候。 */
export const compared = (tokens: number, before: number | undefined, isPast: boolean): string | undefined => {
  if (before === undefined || before === 0) {
    return undefined
  }

  const then = isPast ? say('前一週', 'the week before') : say('上週這個時候', 'this time last week')
  const times = tokens / before

  return Math.abs(times - 1) < EVEN
    ? say(`跟${then}差不多`, `About the same as ${then}`)
    : times >= 2
      ? say(`是${then}的 ${timesOf(times)} 倍`, `${timesOf(times)} times ${then}`)
      : say(
          `比${then}${times > 1 ? '多' : '少'} ${percent(Math.abs(times - 1))}`,
          `${percent(Math.abs(times - 1))} ${times > 1 ? 'more' : 'less'} than ${then}`,
        )
}

/** 一次最多列這麼多，其餘合成一句。 */
const MOST_ROWS = 40

/** 本週（可以翻到前幾週）：總量、跟帳號對帳、每天、每個對話。 */
const weekTab = (ui: Ui, scene: Scene) => {
  const { Box, Button, Text } = ui
  const { past, look, importing, Svg, week, at } = scene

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

  const { total, rows, since, until, isSinceReset, weeksAgo, before } = past.thisWeek
  const isPast = weeksAgo > 0
  const change = compared(total.tokens, before, isPast)
  const sorted = look.sort === 'cost' ? rows : [...rows].sort((a, b) => b.at - a.at)
  const rest = sorted.slice(MOST_ROWS)
  const most = Math.max(...rows.map(row => row.tokens), 1)
  const elsewhere = week === undefined ? 0 : week.percentUsed / 100 - total.share
  const last = isPast ? past.thisWeek.days : past.days.slice(-7)
  const peak = count(Math.max(0, ...last.map(day => day.tokens)))

  return (
    <Box flexDirection="column" gap="md">
      {picker(ui, 'week', weeks(), String(look.weeksAgo) as '0', held => scene.showWeek(Number(held)))}
      <Box flexDirection="column" gap="xs">
        <Text size="caption" dimColor>
          {isPast
            ? say(
                `${clock(since, at)} 到 ${clock(until, at)}，所有對話`,
                `${clock(since, at)} to ${clock(until, at)}, all chats`,
              )
            : say(
                `本週所有對話（${isSinceReset ? `${when(since, at)} 重置後` : '最近 7 天'}）`,
                `All chats ${isSinceReset ? `since the reset ${when(since, at)}` : 'in the last 7 days'}`,
              )}
        </Text>
        <Text size="title" weight="bold" tabular>
          {count(total.tokens)} {tokenWord()}
        </Text>
        {split(ui, scene, total.fresh, total.tokens, total.tokens, 11)}
        {legend(ui, total.fresh, total.tokens)}
        <Text size="footnote">
          {say(`${rows.length} 個對話`, many(rows.length, 'chat'))} · {money(total.usd, look)} · {inCoffee(cupsOf(total.usd, look))}
        </Text>
        {change !== undefined && <Text size="footnote">{change}</Text>}
      </Box>
      {importing !== null && (
        <Text size="caption" color="warning">
          {say(
            `正在補齊漏記的用量 ${importing.done}／${importing.total}，大的對話要一兩分鐘，補完數字會變多。`,
            `Filling in missed usage, ${importing.done} of ${importing.total}. Big chats take a minute or two, and the totals will go up.`,
          )}
        </Text>
      )}
      {whoSpent(ui, scene, past.thisWeek)}
      {week !== undefined &&
        isSinceReset &&
        !isPast &&
        card(
          ui,
          <Text weight="semibold">{say('帳號額度用在哪', 'Where your limit went')}</Text>,
          strip(
            ui,
            scene,
            [
              { share: Math.min(total.share, week.percentUsed / 100), color: FRESH },
              { share: Math.max(0, elsewhere), color: COLORS.GRAY },
            ],
            say(`帳號本週已用 ${week.percentUsed}%`, `Your account has used ${week.percentUsed}% this week`),
          ),
          <Text size="footnote">
            {say(`帳號已用 ${week.percentUsed}%，`, `Your account has used ${week.percentUsed}%, `)}
            {elsewhere > 0.01
              ? say(`這台電腦記到約 ${percent(total.share)}`, `about ${percent(total.share)} recorded on this computer`)
              : say('幾乎都是這台電腦用的', 'almost all of it on this computer')}
          </Text>,
          elsewhere > 0.01 && (
            <Text size="caption" dimColor>
              {say(
                `差的約 ${percent(elsewhere)} 是其他裝置、網頁版，或估算誤差。`,
                `The other ${percent(elsewhere)} or so is other devices, the web app or estimation error.`,
              )}
            </Text>
          ),
        )}
      {Svg !== undefined && (
        <Box flexDirection="column" gap="xs">
          <Box justifyContent="space-between">
            <Text weight="semibold">{say('每天', 'Daily')}</Text>
            <Text size="caption" dimColor>
              {say(`最多 ${peak} token`, `Peak ${peak} tokens`)}
            </Text>
          </Box>
          {roomy(
            ui,
            scene,
            196 / 600,
            <Svg
              source={entrance(scene, isNew => dayBars(last, isNew, !isPast))}
              alt={say(
                `每天：${last.map(day => count(day.tokens)).join('、')} token`,
                `Daily: ${last.map(day => count(day.tokens)).join(', ')} tokens`,
              )}
            />,
          )}
        </Box>
      )}
      <Box flexDirection="column" gap="md">
        <Text weight="semibold">{say('每個對話', 'Chats')}</Text>
        {picker(ui, 'sort', [['cost', say('用最多的', 'Most used')], ['recent', say('最近的', 'Recent')]], look.sort, sort =>
          scene.choose({ sort }),
        )}
        {rows.length === 0 && <Text dimColor>{say('這一週沒有紀錄。', 'No usage recorded for this week.')}</Text>}
        {sorted.slice(0, MOST_ROWS).map(row => weekRow(ui, scene, row, total.tokens, most))}
        {rest.length > 0 && (
          <Text size="caption" dimColor>
            {say(
              `另外 ${rest.length} 個對話，共 ${count(add(rest).tokens)} token`,
              `${many(rest.length, 'more chat')}, ${count(add(rest).tokens)} tokens in total`,
            )}
          </Text>
        )}
      </Box>
      {isPast
        ? planFit(ui, scene, total.share, say('這一週', 'that week’s usage'))
        : past.lastWeek !== undefined && past.lastWeek.share > total.share
          ? planFit(ui, scene, past.lastWeek.share, say('上週整週', 'last week’s usage'))
          : planFit(ui, scene, past.week.share, say('最近 7 天', 'the last 7 days'))}
      {importing === null && (
        <Box>
          <Button key="import" label={say('找回最近 30 天的舊對話', 'Import last 30 days')} onPress={scene.importOld} />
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
  const share = percent(tokens / Math.max(1, whole))

  return (
    <Box key={`stage-${index}`} gap="sm">
      {framed(ui, scene, {
        source: stageDot(index + 1, isCurrent),
        alt: isCurrent ? say('進行中', 'Running') : say(`第 ${index + 1} 段`, `Stage ${index + 1}`),
        width: 24,
        height: 24,
      })}
      <Box flexDirection="column" flexGrow={1} flexShrink={1} gap={0.25}>
        <Box justifyContent="space-between" gap="sm">
          <Text size="footnote" weight={isCurrent ? 'semibold' : 'medium'}>
            {fit(storedTitle(stage.name), Math.max(12, scene.columns - say(20, 15)))}
          </Text>
          <Text size="footnote" weight="semibold" tabular>
            {count(tokens)}
          </Text>
        </Box>
        {split(ui, scene, freshOf(stage.spend), tokens, whole, 5)}
        <Text size="caption" dimColor>
          {isCurrent && say('進行中 · ', 'Running · ')}
          {say(`${stage.steps} 步 · 佔這件事 ${share}`, `${many(stage.steps, 'step')} · ${share} of this task`)}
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
          {say(`接下來：${coming.join('、')}`, `Next: ${coming.join(', ')}`)}
        </Text>
      )}
      {raw.stages?.length === 0 && (
        <Text size="caption" dimColor>
          {say('對話紀錄已經不在，分不出階段。', 'The transcript is gone, so stages can’t be shown.')}
        </Text>
      )}
      {(helpers > 0 || times >= UNUSUAL) && (
        <Text size="caption" dimColor>
          {helpers > 0 && say(`其中小幫手用了 ${count(helpers)} token。`, `Subagents used ${count(helpers)} tokens of this. `)}
          {times >= UNUSUAL &&
            say(`這件事是你平常一件事的 ${timesOf(times)} 倍。`, `That’s ${timesOf(times)} times your usual task.`)}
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
    minutes < 1
      ? say('不到 1 分鐘', 'under 1 min')
      : minutes < 60
        ? say(`${minutes} 分鐘`, `${minutes} min`)
        : say(`${(minutes / 60).toFixed(1)} 小時`, `${(minutes / 60).toFixed(1)} h`)
  const steps = (raw.stages ?? []).reduce((n, stage) => n + stage.steps, 0)

  return (
    <Box key={`thing-${raw.id}`} flexDirection="column" gap={0.25}>
      <Box justifyContent="space-between" gap="sm">
        <Button
          key={`task-${raw.id}`}
          plain
          hover={{ underline: true }}
          label={`${isOpen ? '▾' : '▸'} ${fit(storedTitle(raw.title), Math.max(12, scene.columns - say(16, 11)))}`}
          onPress={() => scene.toggle(raw.id, isOpen)}
        />
        <Text weight="semibold" tabular>
          {count(total.tokens)}
        </Text>
      </Box>
      {split(ui, scene, total.fresh, total.tokens, most, 7)}
      <Box justifyContent="space-between" gap="sm">
        <Text size="caption" dimColor wrap="truncate-end">
          {capital(when(raw.startedAt, at))} · {raw.runningSince === null ? say(`花 ${spent}`, spent) : say('進行中', 'running')}
          {steps > 0 && ` · ${say(`${steps} 步`, many(steps, 'step'))}`}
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
    <Text weight="semibold">{say('這個對話有多長', 'How long this chat is')}</Text>,
    strip(
      ui,
      scene,
      [{ share: Math.min(1, share), color: isCrowded ? COLORS.WARM : COLORS.GOOD }],
      say(`裝了 ${percent(share)}`, `${percent(share)} full`),
    ),
    <Text size="footnote">
      {say(
        `裝了 ${count(context.tokens)}，上限 ${count(context.window)} token`,
        `Holds ${count(context.tokens)} of ${count(context.window)} tokens`,
      )}
    </Text>,
    <Text size="caption" dimColor>
      {say(
        `Claude 每走一步，都要把這 ${count(context.tokens)} 重讀一次`,
        `Claude re-reads these ${count(context.tokens)} tokens at every step`,
      )}
      {isCrowded
        ? say('。換話題時開新對話，會省很多。', '. Starting a new chat for a new topic saves a lot.')
        : say('，單價比新內容低很多。', ', at a much lower price than new content.')}
    </Text>,
    (canTidy(scene) || scene.isTidying) && tidyButton(ui, scene),
  )
}

/** 這個對話，或從本週點進來的那一個。 */
const oneConversation = (ui: Ui, scene: Scene, { title, tasks }: Viewed, isCurrent: boolean) => {
  const { Box, Button, Text } = ui
  const { look } = scene

  if (tasks.length === 0) {
    return <Text dimColor>{say('跟 Claude 說句話，這裡就會開始記。', 'Say something to Claude and usage shows up here.')}</Text>
  }

  const newest = [...tasks].reverse()
  const most = Math.max(...tasks.map(tokensIn), 1)
  const openId = look.open ?? newest[0]?.id
  const all = add(tasks.map(task => totalOf(task, look)))

  return (
    <Box flexDirection="column" gap="md">
      {!isCurrent && (
        <Box>
          <Button key="back" label={say('‹ 返回', '‹ Back')} onPress={() => scene.show(look.tab)} />
        </Box>
      )}
      <Box flexDirection="column" gap="xs">
        <Text size="caption" dimColor maxLines={2}>
          {isCurrent ? say('這個對話一共用了', 'This chat has used') : storedTitle(title)}
        </Text>
        <Text size="title" weight="bold" tabular>
          {count(all.tokens)} {tokenWord()}
        </Text>
        {split(ui, scene, all.fresh, all.tokens, all.tokens, 11)}
        {legend(ui, all.fresh, all.tokens)}
        <Text size="footnote">
          {look.isPaygo !== true && say(`佔一週額度 ${percent(all.share)} · `, `${percent(all.share)} of weekly limit · `)}
          {money(all.usd, look)} · {inCoffee(cupsOf(all.usd, look))}
        </Text>
      </Box>
      {isCurrent && fullness(ui, scene)}
      <Box flexDirection="column" gap="md">
        <Box justifyContent="space-between">
          <Text weight="semibold">{say('每件事', 'Tasks')}</Text>
          <Text size="caption" dimColor>
            {say(`${tasks.length} 件，點標題看階段`, `${tasks.length} total · click for stages`)}
          </Text>
        </Box>
        {newest.slice(0, MOST_TASKS).map(task => thing(ui, scene, task, task.id === openId, most))}
        {newest.length > MOST_TASKS && (
          <Text size="caption" dimColor>
            {say(
              `只列最新 ${MOST_TASKS} 件，合計是全部 ${newest.length} 件。`,
              `Showing the newest ${MOST_TASKS}. The totals cover all ${newest.length} tasks.`,
            )}
          </Text>
        )}
      </Box>
      {isCurrent && scene.now.note !== '' && (
        <Text size="caption" color="warning">
          {storedTitle(scene.now.note)}
        </Text>
      )}
      <Text size="caption" dimColor>
        {say(
          '新內容：Claude 寫的，和第一次讀進來的。重讀前文：每走一步都要把之前的對話再讀一次。',
          'New: what Claude writes, and what it reads for the first time. Re-read: the chat so far, which Claude reads again at every step.',
        )}
      </Text>
      {estimateNote(ui, look)}
    </Box>
  )
}

// ---- 設定 ----

export const seats = (): readonly Option<Look['seat']>[] => [
  ['band', say('輸入框上方', 'Above input')],
  ['widget', say('浮動小視窗', 'Floating')],
  ['off', say('不出現', 'Hidden')],
]

export const alarms = (): readonly Option<Look['alarm']>[] => [
  ['2', say('每 2%', 'Every 2%')],
  ['5', say('每 5%', 'Every 5%')],
  ['10', say('每 10%', 'Every 10%')],
  ['off', say('不提醒', 'Off')],
]

export const alarmWords = ({ alarm }: Look): string =>
  alarm === 'off'
    ? say('不會提醒，用量照樣會記。', 'No reminders. Usage is still recorded.')
    : say(
        `一件事每多用掉一週額度的 ${alarm}%，就在畫面角落說一聲；你離開了才發系統通知。`,
        `Shows a note in the corner each time a task uses another ${alarm}% of your weekly limit. You get a system notification only when you’re away.`,
      )

const setupTab = (ui: Ui, scene: Scene) => {
  const { Box, Text } = ui
  const { look } = scene
  const section = (title: string, control: unknown, note?: string) => (
    <Box flexDirection="column" gap="xs">
      <Text weight="semibold">{title}</Text>
      {control as never}
      {note !== undefined && (
        <Text size="caption" dimColor>
          {note}
        </Text>
      )}
    </Box>
  )

  return (
    <Box flexDirection="column" gap="lg">
      {section('語言 Language', langPicker(ui, scene), say('每個對話都會跟著換。', 'Applies to all your chats.'))}
      {section(
        say('你的 Claude 方案', 'Your Claude plan'),
        payerPicker(ui, scene, look.isPaygo === true ? 'api' : look.plan),
        look.isPaygo === true
          ? say('金額照官方 API 定價算，沒有週額度。', 'Amounts use official API prices. There’s no weekly limit.')
          : say(
              `選對方案，金額才會準。${correction(look) > 1 ? '額度大小已照你帳號的實際用量校正。' : ''}`,
              `Amounts are only right with the right plan.${correction(look) > 1 ? ' The limit is already adjusted to your account’s actual usage.' : ''}`,
            ),
      )}
      {section(
        say('用什麼錢顯示', 'Currency'),
        picker(ui, 'currency', [['twd', say('台幣', 'NT$')], ['usd', say('美元', 'US$')]], look.isTwd ? 'twd' : 'usd', held =>
          scene.choose({ isTwd: held === 'twd' }),
        ),
        say(`1 美元算 ${look.rate} 元台幣。`, `US$1 counts as NT$${look.rate}.`),
      )}
      {scene.Svg !== undefined &&
        section(
          say('踢踢的環境', 'Tappy’s place'),
          <Box flexDirection="column" gap="xs">
            {picker(ui, 'place', places(), look.place, place => scene.choose({ place }))}
            {tableau(ui, scene, scene.Svg)}
          </Box>,
          say('首頁最上面的畫面會換成這裡，其他對話也會跟著換。', 'This is the scene at the top of Home. Your other chats change too.'),
        )}
      {section(
        say('踢踢待在哪', 'Where Tappy stays'),
        picker(ui, 'seat', seats(), look.seat, seat => scene.choose({ seat })),
        look.seat === 'widget'
          ? say('可以拖到聊天區角落或側邊欄。', 'Drag it to a corner of the chat or to the sidebar.')
          : undefined,
      )}
      {section(
        say('叫踢踢出來', 'Call Tappy'),
        <Text weight="bold">/tt</Text>,
        say(
          '在輸入框打 /tt，按 Enter，面板就會打開並重新整理，不花 token。打 Call TT 也可以，但桌面版會用紅框顯示「Hook 已封鎖您的提示」，那是攔下來沒送給 Claude 的意思，不是出錯。',
          'Type /tt in the prompt box and press Enter to open and refresh this panel. It uses no tokens. Call TT works too, but the desktop app shows it in a red box as a prompt blocked by a hook. That only means it wasn’t sent to Claude.',
        ),
      )}
      {look.seat !== 'off' && scene.Svg !== undefined && section(say('踢踢的大小', 'Tappy’s size'), sizePicker(ui, scene), sizeNote())}
      {section(
        say('用很多時提醒我', 'Tell me about heavy use'),
        picker(ui, 'alarm', alarms(), look.alarm, alarm => scene.choose({ alarm })),
        alarmWords(look),
      )}
      {section(
        say('想看更細？', 'Want more detail?'),
        expertButton(ui, scene),
        say(
          '四種 token 的明細、每個模型的單價、匯率和換算方式都在完整數據裡，隨時可以切回來。',
          'Full data has all four token types, the price of each model, the exchange rate and how amounts are worked out. You can switch back any time.',
        ),
      )}
      <Text size="caption" dimColor>
        {say(`踢踢 ${VERSION}。更新後，開著的對話會提示換新版。`, `Tappy ${VERSION}. After an update, open chats offer the new version.`)}
      </Text>
    </Box>
  )
}

const tabs = (): readonly Option<Look['tab']>[] => [
  ['now', say('首頁', 'Home')],
  ['talk', say('這個對話', 'This chat')],
  ['past', say('本週', 'Week')],
  ['settings', say('設定', 'Settings')],
]

export const drawSimple = (ui: Ui, scene: Scene) => {
  const { Box } = ui
  const { look, viewed } = scene

  return (
    <Box flexDirection="column" gap="md">
      {picker(ui, 'tab', tabs(), look.tab, scene.show)}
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
