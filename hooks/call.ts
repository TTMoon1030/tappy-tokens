import type { PromptOrigin } from 'claude-code'

import { say } from './lang'
import { VERSION } from './version'

/**
 * 口令：整句話只有「Call TT」就是在叫踢踢，不是在跟 Claude 說話。
 * 這句話會被攔下來，不送給模型，所以不花 token。夾在別的話裡不算，才不會吃掉使用者要說的事。
 */
const CALL = /^(call[\s_-]*tt[\s.!~。]*|\/(tt|tappy))$/i

/** 全形的字和空白也算，中文輸入法常常打出來；全形的「／tt」不會被當成指令，也在這裡接住。 */
export const isCall = (text: string): boolean => CALL.test(text.normalize('NFKC').trim())

/** 使用者自己送出的：在電腦上打的、手機遙控打的、app 代送的。別的對話、排程和外掛送來的都不算。 */
const BY_PERSON: readonly PromptOrigin['kind'][] = ['composer', 'bridge', 'sdk', 'unclassified']

export const isByPerson = ({ kind }: PromptOrigin): boolean => BY_PERSON.includes(kind)

/** 踢踢來了要說的話；waiting 是等著換上的新版。 */
export const greeting = (waiting: string | null): string =>
  waiting === null
    ? say(`踢踢 ${VERSION} 來了，面板已經更新。`, `Tappy ${VERSION} is here. The panel is up to date.`)
    : say(
        `踢踢 ${VERSION} 來了。新版 ${waiting} 可以用了，按面板上的「換成新版」。`,
        `Tappy ${VERSION} is here. Version ${waiting} is ready: press “Switch to the new version” in the panel.`,
      )
