import type { Lang } from '../types'

/**
 * 介面的語言。中英文寫在同一個地方：say('首頁', 'Home')，改字時才不會漏掉另一種。
 * 語言會換，所以不要在檔案最外層呼叫 say 存成常數，要用的時候再呼叫。
 */
let held: Lang = 'zh'

export const speak = (lang: Lang): void => {
  held = lang
}

export const say = <T>(zh: T, en: T): T => (held === 'en' ? en : zh)

/** 英文的單複數：1 task、3 tasks。 */
export const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`

/** 句子開頭大寫。 */
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * 用量紀錄和別的對話的紙條都存中文，換語言時舊紀錄才不用改；顯示的時候才翻。
 * Claude 自己列的步驟、你打的標題不在這裡，原樣顯示。
 */
const STORED: Readonly<Record<string, string>> = {
  讀資料: 'reading files',
  寫檔案: 'editing files',
  跑指令: 'running commands',
  查資料: 'searching',
  派小幫手: 'handing out work',
  看網頁: 'browsing',
  看說明: 'reading a skill',
  用工具: 'using tools',
  寫回答: 'writing the answer',
  開始前的了解: 'getting oriented',
  小幫手: 'subagents',
  '（自動執行）': '(automatic run)',
  '讀不到對話紀錄，面板裝上之前的任務沒有補算。': 'Couldn’t read this chat’s transcript, so tasks from before Tappy was installed are missing.',
}

/** 存成中文的短詞，照現在的語言說，小寫，接在句子中間用。 */
export const stored = (text: string): string =>
  held === 'zh' ? text : (STORED[text] ?? text.replace(/^排程：/, 'Scheduled: '))

/** 同上，放在開頭時用。 */
export const storedTitle = (text: string): string =>
  held === 'zh' || STORED[text] === undefined ? stored(text) : capital(stored(text))

/** 第一次用、還沒選過語言時，照電腦的設定猜；猜錯可以在面板上改。 */
export const guess = (): Lang => {
  try {
    const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions()

    return /^zh/i.test(locale) || /^Asia\/(Taipei|Hong_Kong|Macau)$/.test(timeZone) ? 'zh' : 'en'
  } catch {
    return 'en'
  }
}
