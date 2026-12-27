import type { MoodKind, Place } from '../types'
import { say } from './lang'
import { office, phaseOf, typist } from './office'
import { cockpit, pilot } from './saucer'
import { sceneOf } from './stage'

/** 踢踢可以待的環境。要再加一個：畫好兩層圖，在這裡和 types 的 Place 補一筆，設定頁就會出現。 */
type Setting = {
  name: () => string
  /** 圖的替代文字。 */
  alt: () => string
  /** 沒事做的時候，首頁怎麼說。 */
  resting: () => string
  back: (kind: MoodKind, at: number) => string
  front: (kind: MoodKind) => string
}

export const PLACES: Readonly<Record<Place, Setting>> = {
  saucer: {
    name: () => say('飛碟', 'Flying saucer'),
    alt: () => say('飛碟駕駛艙', 'The cockpit of a flying saucer'),
    resting: () => say('在駕駛艙待命，等你下一件事', 'In the cockpit, ready for the next task'),
    back: kind => cockpit(sceneOf(kind)),
    front: kind => pilot(sceneOf(kind)),
  },
  office: {
    name: () => say('辦公室', 'Office'),
    alt: () => say('辦公室的工作台', 'A desk in an office'),
    resting: () => say('在桌前待命，等你下一件事', 'At the desk, ready for the next task'),
    back: (kind, at) => office(sceneOf(kind), phaseOf(at)),
    front: kind => typist(sceneOf(kind)),
  },
}
