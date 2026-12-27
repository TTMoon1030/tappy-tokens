import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { say } from './lang'
import { VERSION } from './version'

/**
 * 換新版：硬碟上的踢踢換了版本，開著的對話會提示，按一下就把 /reload-plugins 填進輸入框，按 Enter 就換好，
 * 不用一個一個重開。桌面版只收使用者自己送出的 /reload-plugins（2026-12 實測），所以不能替使用者執行。
 * 只看這台電腦上的檔案，不連網；要不要下載新版還是由使用者決定。
 */
const renewal = atom({ plugin: 'tappy-tokens', key: 'renewal' } as const, null, { shape: 'renewal-1' })

const COMMAND = '/reload-plugins'

/** 上次看到的版本。要連續兩次一樣才算數，避開檔案還在寫的時候。 */
let seen: string | undefined

const slashed = (path: string): string => path.replace(/\\/g, '/').replace(/\/$/, '')
const above = (path: string): string => slashed(path).replace(/\/[^/]*$/, '')

async function json($: EngineInterface, path: string): Promise<unknown> {
  try {
    return JSON.parse(await $.fs.read(path))
  } catch {
    // 沒有這個檔，或剛好寫到一半，下次再看。
    return undefined
  }
}

export type Installed = { plugins?: Record<string, readonly { installPath?: string }[]> }

/** 從 GitHub 裝的每一版各有一個資料夾（…/tappy-tokens/1.3.0），要看安裝紀錄現在指到哪一個。 */
const isCopy = (root: string): boolean => slashed(root).toLowerCase().includes('/plugins/cache/')

/** 重新載入會拿到哪個資料夾。直接讀原資料夾的就是現在這個。 */
export const folderNext = (root: string, { plugins = {} }: Installed): string => {
  const mates = Object.values(plugins)
    .flat()
    .map(({ installPath = '' }) => slashed(installPath))
    .filter(path => above(path).toLowerCase() === above(root).toLowerCase())
  // 不同專案可以各裝各的版本；現在這一份還在紀錄裡，就是沒有更新。
  const isListed = mates.some(path => path.toLowerCase() === slashed(root).toLowerCase())

  return (isCopy(root) && !isListed && mates[0]) || slashed(root)
}

/** 等著換上的新版；沒有就是 null。 */
export async function readRenewal($: EngineInterface): Promise<string | null> {
  const waiting = await read($, renewal)

  // 剛換好的那一刻，紀錄裡還留著現在這一版，不能再叫人換一次。
  return waiting === VERSION ? null : waiting
}

/** 看看硬碟上是不是換了版本。 */
export async function checkVersion($: EngineInterface, home: string): Promise<void> {
  const root = $.plugin.root
  const record = isCopy(root) ? await json($, `${home}/plugins/installed_plugins.json`) : undefined
  const folder = folderNext(root, (record ?? {}) as Installed)
  const { version } = ((await json($, `${folder}/.claude-plugin/plugin.json`)) ?? {}) as { version?: string }
  const isSettled = version !== undefined && version === seen
  seen = version

  if (!isSettled) {
    return
  }

  const waiting = version === VERSION ? null : version

  if (waiting !== (await read($, renewal))) {
    await update($, renewal, () => waiting)
  }
}

/** 按下「換成新版」：把指令填進輸入框，由使用者自己送出。正在打的字不會被蓋掉。 */
export async function offerReload($: EngineInterface): Promise<void> {
  const { text } = await $.prompt.read()
  const isFree = text.trim() === '' || text.trim() === COMMAND
  const { isFilled } = isFree ? await $.prompt.fill({ text: COMMAND, mode: 'replace' }) : { isFilled: false }

  $.ui.toast(
    isFilled
      ? say('已經填進輸入框，按 Enter 就換成新版。', 'It’s in the prompt box. Press Enter to switch.')
      : say(`在這個對話輸入 ${COMMAND} 送出，就換成新版。`, `Send ${COMMAND} in this chat to switch.`),
    { timeoutMs: 8_000 },
  )
}
