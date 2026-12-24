import type { LessonId } from '@/shared/lessons'

/** Сценарии - чистые данные. Компоненты сцены рисуют их и ничего не знают о содержании. */

export type ScenarioId = 'dhcp' | 'arp' | 'ping' | 'dns' | 'tcp' | 'masquerade' | 'port-forward' | 'firewall' | 'vpn'

export type NodeId = 'laptop' | 'camera' | 'router' | 'provider' | 'site' | 'phone'

/** Как роутер отвечает по DHCP: в жизни это решает флаг broadcast в запросе клиента. */
export type DhcpReply = 'all' | 'personal'

/** Отправитель ещё не знает MAC получателя. */
export const UNKNOWN_MAC = 'unknown'
/** Участок за провайдером: MAC там есть, но не наши, и отсюда их не видно. */
export const FOREIGN_MAC = 'foreign'

/** Одна строка наклейки: «От кого» или «Кому». */
export interface Side {
  ip: string
  port?: number
  mac: string
}

export interface Parcel {
  name: string
  from: Side
  to: Side
  /** Что внутри, человеческими словами. */
  inside: string
  /** Запас прыжков. Пишем, только когда речь о нём. */
  ttl?: number
}

export type FieldId = 'fromIp' | 'fromPort' | 'fromMac' | 'toIp' | 'toPort' | 'toMac'

export interface PageRow {
  label: string
  value: string
}

/** Страница, которую роутер сейчас держит открытой: тетрадь соединений, аренды, кэш или правило. */
export interface RouterPage {
  title: string
  /** Как это место называется в WinBox. */
  tab: string
  rows: PageRow[]
  /** Что роутер сделал на этом шаге: записал строчку, нашёл её или сверил посылку с правилом. */
  mark?: 'written' | 'found' | 'matched'
}

export interface Step {
  id: string
  title: string
  /** Путь по узлам: первый - откуда летит, последний - где посылка стоит на паузе. Один узел - стоит на месте. */
  path: NodeId[]
  /** На наклейке MAC последнего участка пути: именно их видит узел, у которого посылка остановилась. */
  parcel: Parcel
  /** Шаг, чья посылка едет дальше. По разнице с ним видно, что переклеили. */
  continues?: string
  /** Крик на всю локальную сеть: копии получают все. */
  shout?: boolean
  /** Штамп на посылке: решение фильтра или её судьба. */
  stamp?: { text: string; tone: 'ok' | 'bad' }
  /** «Простыми словами»: два коротких абзаца. */
  plain: string[]
  /** Пояснения к полям, если обычных из словаря мало. */
  notes?: Partial<Record<FieldId, string>>
  winbox: { path: string; note: string }
  page: RouterPage
  /** Что ноутбук знает к концу шага. */
  laptop?: { ip?: string; knows?: PageRow }
}

export interface Scenario {
  id: ScenarioId
  label: string
  /** Термин рядом с названием: его ученик встретит в WinBox. */
  term?: string
  question: string
  /** Что это, зачем придумали и что было бы без этого. По одной-две фразы. */
  intro: { what: string; why: string; without: string }
  /** Урок, где об этом подробно. */
  lesson: LessonId
  /** Кто участвует. Остальные узлы на схеме приглушены. */
  actors: NodeId[]
  steps: Step[]
  /** Развилка: часть шагов в жизни бывает двух видов. */
  fork?: { label: string; note: string; options: { value: DhcpReply; label: string; steps: Step[] }[] }
}
