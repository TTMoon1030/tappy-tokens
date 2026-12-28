import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Look, Past, PastRow } from '../types'
import { alarmOf, warn } from './alarm'
import {
  countStep,
  finishTask,
  flush,
  homeFolder,
  inBackground,
  openConversation,
  readConversation,
  startAgent,
  startTask,
} from './book'
import { greeting, isByPerson, isCall } from './call'
import { importOld, loadPast, loadViewed, stampOf } from './history'
import { known, needsMending, packed } from './kept'
import type { Choice } from './kept'
import { guess, say, speak } from './lang'
import { leave, lookAround, readOthers, share } from './live'
import type { Week } from './pace'
import { allowanceOf, learnFrom } from './plans'
import { countHelper, dozeOff, feel, followSession, noteOf, readMood, settleMood, wakeUp } from './mood'
import { drawBuddy, drawButton, drawPane, drawTrouble } from './pane'
import { checkVersion, offerReload, readRenewal } from './renew'
import { checkIn, checkOut } from './roll'
import { mentionLength, noteCompacted, readTidying, resetTidying, tidy } from './tidy'

const PANE = 'tappy-tokens'
const title = (): string => say('踢踢 Tappy Tokens', 'Tappy Tokens')

/** 踢踢的浮動小視窗；展開它就是整個面板。 */
const BUDDY = 'tally'

const past = atom({ plugin: 'tappy-tokens', key: 'past' } as const, null, { shape: 'past-7' })
const viewed = atom({ plugin: 'tappy-tokens', key: 'viewed' } as const, null, { shape: 'viewed-1' })
const importing = atom({ plugin: 'tappy-tokens', key: 'importing' } as const, null, {
  shape: 'importing-1',
})
const look = atom(
  { plugin: 'tappy-tokens', key: 'look' } as const,
  {
    lang: 'zh',
    tab: 'now',
    open: null,
    isTwd: true,
    rate: 33.1,
    basis: 'plan',
    plan: 'ultra',
    allowances: {},
    sort: 'recent',
    seat: 'band',
    size: 100,
    place: 'saucer',
    alarm: '5',
    weeksAgo: 0,
    isExpert: false,
    enteredAt: 0,
  },
  { shape: 'look-10' },
)

/** 上次算「所有對話」時，存檔資料夾的樣子。 */
let lastStamp = ''

/** 上次檢查有沒有漏記的是什麼時候；別的對話關掉後才補得到，所以隔一陣子再看一次。 */
let repairedAt = 0
const REPAIR_EVERY = 60 * 60_000

/** 帳號這週的額度用了多少；不是用訂閱登入就沒有。 */
const readWeek = async ($: EngineInterface): Promise<Week | undefined> =>
  (await $.session.usage()).rateLimits.find(limit => limit.kind === 'seven_day')

/** 「所有對話」要用；簡單版的首頁也要今天的合計。 */
const needsPast = ({ tab, isExpert }: Look): boolean =>
  tab === 'past' || (tab !== 'settings' && !isExpert)

/** 用帳號實際的百分比校正一週總用量；有改才回傳 true。 */
const learn = async ($: EngineInterface, { thisWeek }: Past, week: Week): Promise<boolean> => {
  const held = await read($, look)

  // 還沒選方案就校正，會拿錯的方案去比。
  if (held.hasPlan !== true || held.isPaygo === true || thisWeek.weeksAgo > 0 || !thisWeek.isSinceReset || (await read($, importing)) !== null) {
    return false
  }

  const learned = learnFrom(held, week, thisWeek.total.share * allowanceOf(held))

  if (learned === undefined) {
    return false
  }

  const next = await update($, look, before => ({ ...before, learned }))
  await $.store.set('settings', packed(await $.store.get('settings'), { learned }))

  return allowanceOf(next) !== allowanceOf(held)
}

const refreshPast = async ($: EngineInterface): Promise<void> => {
  try {
    await flush($)
    lastStamp = await stampOf($, homeFolder())
    const week = await readWeek($)
    const load = async () =>
      loadPast(
        $,
        homeFolder(),
        await $.clock.now(),
        await read($, look),
        Date.parse(week?.resetsAt ?? '') || undefined,
      )
    const found = await load()
    // 校正過額度，比例和金額都會變，重算一次。
    const isLearned = week !== undefined && (await learn($, found, week))
    const shown = isLearned ? await load() : found
    await update($, past, () => shown)
  } catch (error) {
    const none = { usd: 0, share: 0, tokens: 0, fresh: 0 }
    const thisWeek = { weeksAgo: 0, since: 0, until: 0, days: [], isSinceReset: false, total: none, rows: [], typical: 0, helpers: { usd: 0, share: 0, tokens: 0 }, saving: 0 }
    const problem = say(`讀不到用量紀錄：${String(error)}`, `Couldn’t read the usage records: ${String(error)}`)
    await update($, past, held => ({
      ...(held ?? { rows: [], today: none, week: none, month: none, days: [], thisWeek }),
      problem,
    }))
  }
}

const enterTab = async ($: EngineInterface, tab: Look['tab']): Promise<Look> => {
  const enteredAt = await $.clock.now()
  await update($, viewed, () => null)

  return update($, look, before => ({
    ...before,
    tab,
    enteredAt,
    open: null,
    // 看完上週的某個對話按返回，要回到上週。
    weeksAgo: before.tab === tab ? before.weeksAgo : 0,
  }))
}

/** 「本週」翻到幾週前。 */
const showWeek = async ($: EngineInterface, weeksAgo: number): Promise<void> => {
  const enteredAt = await $.clock.now()
  await update($, look, before => ({ ...before, weeksAgo, enteredAt }))
  await refreshPast($)
}

const showTab = async ($: EngineInterface, tab: Look['tab']): Promise<void> => {
  if (needsPast(await enterTab($, tab))) {
    await refreshPast($)
  }
}

const viewRow = async (
  $: EngineInterface,
  row: Pick<PastRow, 'ids' | 'title'>,
): Promise<void> => {
  await flush($)
  const found = await loadViewed($, homeFolder(), row, await $.clock.now())
  const enteredAt = await $.clock.now()
  await update($, look, held => ({ ...held, open: null, enteredAt }))
  await update($, viewed, () => found)
}

/** 補算舊對話；做完或中途出錯，都要把進度收掉。isRepair 是只補有缺的，沒缺就什麼都不做。 */
const startImport = async ($: EngineInterface, isRepair = false): Promise<void> => {
  if ((await read($, importing)) !== null) {
    return
  }

  let done = 1

  try {
    if (!isRepair) {
      await update($, importing, () => ({ done: 0, total: 0 }))
    }

    done = await importOld(
      $,
      homeFolder(),
      await $.clock.now(),
      await $.session.id(),
      isRepair,
      progress => update($, importing, () => progress),
    )
  } finally {
    await update($, importing, () => null)

    if (done > 0 && needsPast(await read($, look))) {
      await refreshPast($)
    }
  }
}

/**
 * 照設定打開或收起浮動小視窗。只有桌面版有這種小視窗，別的地方會變成一般面板，所以不開。
 */
const seatBuddy = async ($: EngineInterface): Promise<void> => {
  const isWanted =
    (await read($, look)).seat === 'widget' && (await $.session.surfaces()).includes('desktop')
  const isOpen = (await $.ui.panes()).some(pane => pane.id === BUDDY)

  if (isWanted && !isOpen) {
    await $.ui.open({ id: BUDDY, title: title(), placement: 'widget' })
  } else if (!isWanted && isOpen) {
    await $.ui.close({ id: BUDDY })
  }
}

/** 改設定，並跨對話記住。 */
const choose = async ($: EngineInterface, choice: Choice): Promise<void> => {
  const hasPlan = (await read($, look)).hasPlan === true || choice.plan !== undefined || choice.isPaygo === true
  const held = await update($, look, before => ({ ...before, ...choice, hasPlan }))
  speak(held.lang)
  const { lang, isTwd, rate, basis, plan, isPaygo, allowances, learned, sort, seat, size, place, alarm, isExpert } = held
  await $.store.set('settings', packed(await $.store.get('settings'), {
    lang, isTwd, rate, basis, plan, hasPlan, isPaygo, allowances, sort, seat, size, place, alarm, isExpert, ...(learned && { learned }),
  }))

  if (choice.seat !== undefined) {
    await seatBuddy($)
  }

  if (choice.isExpert !== undefined) {
    await showTab($, 'now')
  } else if (needsPast(held)) {
    await refreshPast($)
  }
}

const setRate = async ($: EngineInterface, text: string): Promise<void> => {
  const rate = Number(text.trim())

  if (rate > 0 && rate < 1000) {
    await choose($, { rate })
  } else {
    $.ui.toast(say('匯率要填數字，例如 33.1', 'Enter the exchange rate as a number, for example 33.1'))
  }
}

const setAllowance = async ($: EngineInterface, text: string): Promise<void> => {
  const allowance = Number(text.replace(/[,\s]/g, ''))
  const { plan, allowances } = await read($, look)

  if (allowance > 0 && allowance < 1_000_000) {
    await choose($, { allowances: { ...allowances, [plan]: allowance } })
  } else {
    $.ui.toast(say('一週總用量要填美元數字，例如 2045', 'Enter the weekly total in US dollars, for example 2045'))
  }
}

/** 讀共用的設定；存法會讓舊版畫不出來的話，順手改成舊版也看得懂的。 */
const readKept = async ($: EngineInterface): Promise<Choice | undefined> => {
  const stored = await $.store.get('settings')
  const choices = known(stored)

  if (needsMending(stored)) {
    await $.store.set('settings', packed(stored, choices ?? {}))
  }

  return choices
}

const restoreLook = async ($: EngineInterface): Promise<void> => {
  const choices = await readKept($)

  // 沒有 hasPlan 的是舊版留下的設定，那時候改任何設定都會連方案一起存。
  const hasPlan = choices?.hasPlan ?? choices?.plan !== undefined

  // 有英文版以前就在用的人，設定裡沒有語言，維持中文；第一次用的才照電腦猜，幣別跟著語言。
  const first = guess()
  const fresh = choices === undefined ? { lang: first, isTwd: first === 'zh' } : { lang: 'zh' as const }
  const held = await update($, look, before => ({ ...before, ...fresh, ...choices, hasPlan }))
  speak(held.lang)
}

/** 在別的對話改了語言、位置、大小或環境，這裡也跟著變。 */
const followLook = async ($: EngineInterface): Promise<void> => {
  const choices = await readKept($)
  const held = await read($, look)
  const { lang = held.lang, seat = held.seat, size = held.size, place = held.place } = choices ?? {}

  if (lang !== held.lang || seat !== held.seat || size !== held.size || place !== held.place) {
    speak(lang)
    await update($, look, before => ({ ...before, lang, seat, size, place }))
  }
}

const isPaneOpen = async ($: EngineInterface): Promise<boolean> =>
  (await $.ui.panes()).some(pane => pane.id === PANE)

const openPane = async ($: EngineInterface): Promise<void> => {
  // 設定可能剛在別的對話改過，打開時重新讀一次。
  await restoreLook($)
  await update($, look, before => ({ ...before, weeksAgo: 0 }))
  const held = await enterTab($, (await read($, look)).tab)
  await $.ui.open({ id: PANE, title: title() })

  // 先打開再算合計，紀錄多的時候才不會按了沒反應。
  if (needsPast(held)) {
    inBackground(refreshPast($))
  }

  // 把漏記的自動補齊。
  const at = await $.clock.now()

  if (at - repairedAt > REPAIR_EVERY) {
    repairedAt = at
    inBackground(startImport($, true))
  }
}

const togglePane = async ($: EngineInterface): Promise<void> => {
  if (await isPaneOpen($)) {
    await $.ui.close({ id: PANE })
  } else {
    await openPane($)
  }
}

/** 叫踢踢出來：已經開著就關掉重開，畫面、設定和用量全部重新讀一次。回傳要說的話。 */
const summon = async ($: EngineInterface): Promise<string> => {
  if (await isPaneOpen($)) {
    await $.ui.close({ id: PANE })
  }

  await openPane($)

  return greeting(await readRenewal($))
}

/** 告訴別的對話這裡在做什麼。 */
const tellOthers = async ($: EngineInterface): Promise<void> =>
  share($, homeFolder(), await readConversation($), await readMood($))

/** 看看別的對話在做什麼。 */
const watchOthers = async ($: EngineInterface): Promise<void> =>
  lookAround($, homeFolder(), await $.session.id())

/** 定時存檔；面板開著時才更新畫面，而且真的有變才動。 */
const tick = async ($: EngineInterface): Promise<void> => {
  await flush($)
  await dozeOff($)
  await tellOthers($)
  await followLook($)
  await seatBuddy($)
  inBackground(checkVersion($, homeFolder()))

  if (!(await isPaneOpen($))) {
    return
  }

  if (needsPast(await read($, look)) && (await stampOf($, homeFolder())) !== lastStamp) {
    await refreshPast($)
  } else if ((await readConversation($)).tasks.at(-1)?.runningSince != null) {
    // 進行中的時間要往前走。
    $.ui.invalidate('ui.render')
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await restoreLook($)
    await $.command.register({
      name: 'tappy-tokens',
      aliases: ['tt', 'tappy', 'taxi', 'tally'],
      description: say('打開踢踢 Tappy Tokens：每次任務用了多少 token、換算多少錢', 'Open Tappy Tokens: tokens and cost of every task'),
    })
    // 上次補算到一半就重新載入的話，進度不會再動了。
    await update($, importing, () => null)
    await resetTidying($)
    await openConversation($)
    await wakeUp($, (await readConversation($)).tasks.at(-1)?.runningSince != null)
    inBackground(checkIn($, homeFolder()))
    inBackground(seatBuddy($))
    $.clock.every(15_000, () => inBackground(tick($)))
    // 等你的事要快點看到，所以看別的對話比較勤；只讀幾個小檔，沒變就不重讀。
    $.clock.every(5_000, () => inBackground(watchOthers($)))

    return next(e)
  })

  // 只給人看，不放進 Claude 讀的內容，才不會為了看用量又花用量。
  on('command.run', { command: 'tappy-tokens' }, async $ => ({ text: await summon($), isTextDisplayOnly: true }))

  on('prompt.submit', async ($, e, next) => {
    const isPlain = e.command === undefined && e.isMeta !== true && (e.attachments ?? []).length === 0

    if (!isPlain || !isByPerson(e.origin) || !isCall(e.text)) {
      return next(e)
    }

    try {
      return { drop: await summon($) }
    } catch (error) {
      // 打不開也要攔下來；放過去的話，Claude 會花 token 猜這句話是什麼意思。
      return { drop: say(`踢踢打不開：${String(error)}`, `Tappy couldn’t open: ${String(error)}`) }
    }
  })

  // 自己關掉小視窗的人，讓踢踢回到輸入框上方，才不會找不到。
  on('ui.close', { id: BUDDY }, async ($, e, next) => {
    const closed = await next(e)

    if (e.origin.kind === 'person') {
      await choose($, { seat: 'band' })
    }

    return closed
  })

  on('session.state', async ($, e, next) => {
    await followSession($, e.status)
    await tellOthers($)

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      await startTask($, e.turnId, e.text)
      await feel($, 'think')
    } else {
      await startAgent($, e.agentId)
      await countHelper($, e.agentId, true)
    }

    await tellOthers($)

    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    if (e.agentId === undefined && e.index > 0) {
      await feel($, 'think')
    }

    const response = yield* next(e)

    if (e.agentId === undefined && response.toolUses.length > 0) {
      await feel($, 'work', noteOf(response.toolUses.map(use => use.name)))
      await tellOthers($)
    }

    if (response.usage !== null) {
      const step = await countStep($, e.agentId, response.usage, response.toolUses)
      const alarm = step && alarmOf(step.before, step.after, await read($, look))

      if (alarm !== undefined) {
        inBackground(warn($, alarm))
      }
    }

    return response
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      await finishTask($, e.durationMs)
      inBackground(mentionLength($, await read($, look)))
      await settleMood($, e.reason === 'answer' ? 'done' : e.reason === 'aborted' ? 'idle' : 'oops')
    } else {
      await countHelper($, e.agentId, false)
    }

    await tellOthers($)
    await flush($)

    return next(e)
  })

  on('session.compact', async ($, e, next) => {
    const done = await next(e)

    // 子代理自己的整理、還沒套用的預先整理都不算。
    if (e.agentId === undefined && e.trigger !== 'precompute') {
      noteCompacted(done)
    }

    return done
  })

  on('session.end', async ($, e, next) => {
    await leave($, homeFolder())
    await flush($)
    await checkOut($, homeFolder()).catch(() => undefined)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const held = await read($, look)

    if (e.props.hasSurvey || held.seat !== 'band') {
      return next(e)
    }

    const ui = $.ui.resolve(e)

    return drawButton(
      ui,
      {
        now: await readConversation($),
        look: held,
        week: await readWeek($),
        at: await $.clock.now(),
        mood: await readMood($),
        others: await readOthers($),
        renewal: await readRenewal($),
        Svg: e.surface !== 'terminal' && 'Svg' in ui ? ui.Svg : undefined,
      },
      () => togglePane($),
    )
  })

  on('ui.render', { component: 'Pane', requestId: [PANE, BUDDY] }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const scene = {
      now: await readConversation($),
      past: await read($, past),
      importing: await read($, importing),
      viewed: await read($, viewed),
      look: await read($, look),
      at: await $.clock.now(),
      columns: e.props.bodyColumns,
      Svg: e.surface !== 'terminal' && 'Svg' in ui ? ui.Svg : undefined,
      show: (tab: Look['tab']) => showTab($, tab),
      showWeek: (weeksAgo: number) => showWeek($, weeksAgo),
      toggle: (taskId: string, isOpen: boolean) =>
        update($, look, held => ({ ...held, open: isOpen ? '' : taskId })),
      week: await readWeek($),
      context: (await $.session.usage()).context,
      isTidying: await readTidying($),
      tidy: () => inBackground(tidy($)),
      mood: await readMood($),
      others: await readOthers($),
      renewal: await readRenewal($),
      reload: () => inBackground(offerReload($)),
      choose: (choice: Choice) => choose($, choice),
      setRate: (text: string) => setRate($, text),
      setAllowance: (text: string) => setAllowance($, text),
      importOld: () => inBackground(startImport($)),
      viewRow: (row: Pick<PastRow, 'ids' | 'title'>) => viewRow($, row),
    }

    try {
      return e.props.placement === 'widget' ? drawBuddy(ui, scene) : drawPane(ui, scene)
    } catch (error) {
      // 畫不出來就說一聲，並給一條路；不接住的話，app 只會顯示一片空白。
      return drawTrouble(ui, scene, String(error))
    }
  })
}
