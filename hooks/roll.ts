import type { EngineInterface } from 'claude-code'

import { VERSION } from './version'

/**
 * 點名：每個對話載入踢踢時，記一筆自己跑的是哪一版，放在 tappy-tokens/open/。
 * 發佈新版後看這裡，就知道哪些開著的對話已經換好（deploy.sh 會數）。只留在這台電腦。
 */
const folderOf = (home: string): string => `${home}/tappy-tokens/open`

/** 這麼久沒重新載入的紀錄，多半是當掉沒收走的。 */
const OLD = 30 * 24 * 60 * 60_000

export async function checkIn($: EngineInterface, home: string): Promise<void> {
  if (home === '') {
    return
  }

  const folder = folderOf(home)
  const at = await $.clock.now()
  await $.fs.write(`${folder}/${await $.session.id()}.json`, JSON.stringify({ version: VERSION, at }))

  for (const { name, mtimeMs } of await $.fs.list(folder)) {
    if (name.endsWith('.json') && at - mtimeMs > OLD) {
      await $.fs.remove(`${folder}/${name}`)
    }
  }
}

export async function checkOut($: EngineInterface, home: string): Promise<void> {
  if (home !== '') {
    await $.fs.remove(`${folderOf(home)}/${await $.session.id()}.json`)
  }
}
