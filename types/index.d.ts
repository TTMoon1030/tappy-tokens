/** 四種 token。長條圖由左到右照這個順序畫，顏色跟著種類走。 */
export type Kind = 'output' | 'write' | 'read' | 'input'

/** 某一種 token 用了多少，照官方單價是多少美元。 */
export type Amount = { tokens: number; usd: number }

export type Spend = Record<Kind, Amount>

/** 任務裡的一個階段：Claude 列的步驟，或它在做的事。 */
export type Stage = {
  name: string
  startedAt: number
  /** 主對話在這個階段走了幾步。 */
  steps: number
  /** 含子代理用掉的。 */
  spend: Spend
  /** 是照步驟清單切的，不是照動作猜的。 */
  isPlanned: boolean
}

/** Claude 最近列的步驟清單，和做到第幾步。 */
export type Plan = { items: string[]; at: number; taskId: string }

/** 一次任務：你送出一則訊息，到 Claude 做完為止。 */
export type Task = {
  id: string
  title: string
  startedAt: number
  /** 已經做完的部分花了多久（毫秒）。 */
  ms: number
  /** 正在跑的話，這一段是什麼時候開始的。 */
  runningSince: number | null
  /** 主對話用掉的，按模型分。 */
  main: Record<string, Spend>
  /** 子代理、workflow 等背景工作用掉的，按模型分。 */
  agents: Record<string, Spend>
  /** Claude Code 帳上有、但不屬於任何一步的美元：搜尋費、壓縮對話、快速模式加價。 */
  other: number
  /** 舊版沒有記，會從對話紀錄補。 */
  stages?: Stage[]
}

export type Conversation = {
  id: string
  folder: string
  tasks: Task[]
  /** 有任務沒補算到時，要告訴使用者的話。 */
  note: string
  /** 按「補算舊對話」讀進來的；之後真的打開這個對話時要重新補算。 */
  isImported?: true
  plan?: Plan
}

/** 「所有對話」的一列；同名的排程會併成一列，所以可能是好幾個對話。 */
export type PastRow = {
  ids: string[]
  title: string
  folder: string
  at: number
  count: number
  usd: number
  /** 佔一週額度的比例，1 是整週。 */
  share: number
}

/** fresh 是新產生的 token；tokens 減掉它，就是重讀前文的。 */
export type PastTotal = { usd: number; share: number; tokens: number; fresh: number }

/** 本週的一個對話（或同名的排程）。 */
export type WeekRow = PastTotal & {
  ids: string[]
  title: string
  folder: string
  at: number
  count: number
}

/** 某一天的用量，at 是那天的零點。 */
export type Day = { at: number; usd: number; tokens: number; fresh: number }

/** 正在看的那一週，不一定是這一週。 */
export type ThisWeek = {
  /** 幾週前，0 是這一週。 */
  weeksAgo: number
  /** 那一週從什麼時候開始：額度重置的時間；不知道的話是 7 天前。 */
  since: number
  /** 到什麼時候為止；這一週就是下次重置。 */
  until: number
  isSinceReset: boolean
  /** 那一週的每一天，舊的在前。 */
  days: Day[]
  /** 再前一週過了同樣久的時候用了多少 token；還沒過滿一天，或太久以前沒有紀錄的，就沒有。 */
  before?: number
  total: PastTotal
  /** 全部對話，用得多的在前。 */
  rows: WeekRow[]
  /** 那週每件事用量的中位數，拿來比「平常」。 */
  typical: number
  /** 小幫手（子代理）用掉的部分。 */
  helpers: { tokens: number; share: number; usd: number }
  /** 小幫手的份量全換成 Sonnet 單價，可以少用多少（佔一週額度的比例）。 */
  saving: number
}

/** 所有對話的總覽。金額是美元，已照 Look 的 basis 換算。 */
export type Past = {
  rows: PastRow[]
  today: PastTotal
  /** 上一個完整的額度週；不知道什麼時候重置就沒有。 */
  lastWeek?: PastTotal
  week: PastTotal
  month: PastTotal
  /** 最近 14 天，每天一筆，舊的在前。 */
  days: Day[]
  thisWeek: ThisWeek
  /** 讀取失敗時要告訴使用者的話。 */
  problem?: string
}

/** 從「所有對話」點進去看的那一列。 */
export type Viewed = { title: string; tasks: Task[] }

/** 補算舊對話的進度。 */
export type Importing = { done: number; total: number }

export type PlanId = 'pro' | 'max' | 'ultra'

/** 一件事每用掉一週額度的百分之幾，就提醒一次；off 是不提醒。 */
export type Alarm = '2' | '5' | '10' | 'off'

/** 從帳號實際用量反推的一週總用量，照 API 定價值多少美元。 */
export type Learned = { plan: PlanId; allowance: number; percent: number; resetsAt: string }

export type Lang = 'zh' | 'en'

/** 踢踢待在哪個環境，見 hooks/places.ts。 */
export type Place = 'saucer' | 'kitchen' | 'office'

export type Look = {
  lang: Lang
  /** talk 是簡單版的「這個對話」。 */
  tab: 'now' | 'talk' | 'past' | 'settings'
  /** 展開中的任務；null 是跟著最新的任務，空字串是全部收起來。 */
  open: string | null
  isTwd: boolean
  /** 1 美元換多少台幣。 */
  rate: number
  /** 金額怎麼算：照 API 定價，或照佔訂閱週額度的比例分攤訂閱費。 */
  basis: 'api' | 'plan'
  plan: PlanId
  /** 選過方案了沒；第一次打開還沒選，就先請他選，不然金額會差好幾倍。 */
  hasPlan?: boolean
  /** 用 API 付費，沒有訂閱，也就沒有週額度。 */
  isPaygo?: boolean
  /** 使用者自己改過的一週總用量（照 API 定價值多少美元）；沒改過的方案用預設值。 */
  allowances: Partial<Record<PlanId, number>>
  /** 用帳號實際的百分比校正出來的；還沒校正過就沒有。 */
  learned?: Learned | null
  /** 「所有對話」的排序。 */
  sort: 'recent' | 'cost'
  /** 踢踢待在哪：輸入框上方、可以拖的浮動小視窗、或不出現。 */
  seat: 'band' | 'widget' | 'off'
  /** 踢踢多大，百分比；100 是原本的大小，圖和旁邊的字一起變。 */
  size: number
  /** 首頁大畫面的環境。 */
  place: Place
  alarm: Alarm
  /** 「本週」正在看幾週前，0 是這一週。 */
  weeksAgo: number
  /** 完整數據版：token、單價、模型。平常用簡單版。 */
  isExpert: boolean
  /** 什麼時候打開這一頁的；剛打開的那一下才播進場動畫。 */
  enteredAt: number
}

export type MoodKind = 'idle' | 'think' | 'work' | 'wait' | 'done' | 'oops' | 'sleep'

export type Mood = {
  kind: MoodKind
  /** 正在做什麼，例如「跑指令」。 */
  note: string
  since: number
  /** 正在跑的子代理數量。 */
  helpers: number
}

/** 別的對話留的紙條：它在做什麼、這次任務用了多少。 */
export type LiveRow = {
  id: string
  title: string
  folder: string
  kind: MoodKind
  note: string
  helpers: number
  /** 什麼時候寫的。 */
  at: number
  task: Task
}

declare module 'claude-code' {
  interface PluginState {
    'tappy-tokens': {
      now: Shaped<Conversation>
      past: Shaped<Past | null>
      importing: Shaped<Importing | null>
      /** 正在整理這個對話。 */
      tidying: Shaped<boolean>
      /** 硬碟上等著換上的新版本。 */
      renewal: Shaped<string | null>
      viewed: Shaped<Viewed | null>
      mood: Shaped<Mood>
      others: Shaped<LiveRow[]>
      look: Shaped<Look>
    }
  }
}
