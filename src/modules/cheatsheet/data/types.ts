import type { RosVersion } from '@/core/router/types'
import type { CheckId } from '../logic/router-checks'
import type { TrainerLink } from '../trainer'

/**
 * Содержание шпаргалки - это данные, экран их только рисует.
 * Разметка в текстах одна: обратные кавычки вокруг слов из WinBox, `Renew` или `Bridge > Ports`.
 * IP-адреса подсвечиваются сами.
 */

/** Место в WinBox. */
export interface Place {
  /** Дорога по меню и вкладкам, как на экране. Пусто - такого пункта в этой версии нет. */
  path: string[]
  /** Что там искать: поле, кнопку, вкладку диалога. */
  detail?: string
  /** То же окно в тренажёре. */
  open?: TrainerLink
}

// ---------- куда переехали кнопки ----------

export type MoveGroupId = 'wifi' | 'bridge' | 'routes' | 'system' | 'same'

export interface MoveGroup {
  id: MoveGroupId
  title: string
  /** Синонимы для поиска, общие для всей группы. */
  words: string
}

export type MoveRow = {
  id: string
  group: MoveGroupId
  /** Что человек хочет сделать или найти. */
  task: string
  note?: string
  /** Слова, по которым строку тоже должны находить: синонимы и названия полей. */
  words?: string
} & ({ v6: Place; v7: Place } | { both: Place })

export interface WinboxRow {
  id: string
  task: string
  v3: string
  v4: string
  words?: string
}

// ---------- диагностика ----------

/** Строка списка, как её рисует WinBox. */
export interface WbRow {
  flags?: string
  cells: string[]
  look?: 'disabled' | 'invalid'
  /** Комментарий отдельной строкой над записью. */
  comment?: string
}

export type Picture =
  | { kind: 'list'; title: string; columns: string[]; rows: WbRow[] }
  /** Кусок диалога: подпись и значение, true и false - галочка. */
  | { kind: 'fields'; title: string; fields: { label: string; value: string | boolean }[] }
  /** Верхняя панель WinBox с нажатой кнопкой Safe Mode. */
  | { kind: 'safe-mode' }
  /** Адресная строка браузера на телефоне. */
  | { kind: 'url'; text: string }

export interface Symptom {
  /** Что видишь вместо нужного. */
  see: string
  /** Как эта строка выглядит в списке. */
  sample?: WbRow
  /** Что это значит и что нажать. */
  text: string
}

export interface TroubleStep {
  id: string
  title: string
  /** Дорога в меню WinBox. Если смотреть надо не в нём, вместо дороги - where. */
  path: string[]
  where?: string
  open?: TrainerLink
  /** Что сделать и что должно быть видно. */
  text: string
  picture: Picture
  otherwise: Symptom[]
  /** Вопрос к роутеру тренажёра. Без него пункт можно проверить только на настоящем роутере. */
  check?: CheckId
}

export type TroubleId = 'no-internet' | 'port-forward' | 'wifi-vlan' | 'no-address'

export interface Trouble {
  id: TroubleId
  title: string
  about: string
  /** Сначала самое дешёвое и частое. */
  steps: (version: RosVersion) => TroubleStep[]
  /** Всё проверено, а беда осталась. */
  after: string
}
