import type { MoodKind, Place } from '../types'
import { say } from './lang'
import { cook, kitchen } from './kitchen'
import { office, phaseOf, typist } from './office'
import { pilot, saucer } from './saucer'
import { sceneOf } from './stage'

/** 踢踢可以待的環境。要再加一個：畫好兩層圖，在這裡和 types 的 Place 補一筆，設定頁就會出現。 */
type Setting = {
  name: () => string
  /** 圖的替代文字。 */
  alt: () => string
  /** 沒事做的時候，首頁怎麼說。 */
  resting: () => string
  /** 後面的房間，完全靜止；at 是現在的時間，要跟著天色變的才用。 */
  back: (at: number) => string
  /** 前面的踢踢和會變的東西。 */
  front: (kind: MoodKind) => string
}

export const PLACES: Readonly<Record<Place, Setting>> = {
  saucer: {
    name: () => say('飛碟', 'Flying saucer'),
    alt: () => say('飛碟裡面', 'Inside a flying saucer'),
    resting: () => say('在飛碟裡待命，等你下一件事', 'In the saucer, ready for the next task'),
    back: saucer,
    front: kind => pilot(sceneOf(kind)),
  },
  kitchen: {
    name: () => say('料理', 'Cooking'),
    alt: () => say('廚房', 'A kitchen'),
    resting: () => say('在廚房待命，等你下一件事', 'In the kitchen, ready for the next task'),
    back: kitchen,
    front: kind => cook(sceneOf(kind)),
  },
  office: {
    name: () => say('辦公室', 'Office'),
    alt: () => say('辦公室的工作台', 'A desk in an office'),
    resting: () => say('在桌前待命，等你下一件事', 'At the desk, ready for the next task'),
    back: at => office(phaseOf(at)),
    front: kind => typist(sceneOf(kind)),
  },
}
