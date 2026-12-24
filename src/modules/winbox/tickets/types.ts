import type { QuestId } from '@/shared/quests'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import type { ProbeId } from '@/core/sim/types'
import type { LessonId } from '@/shared/lessons'
import type { TicketId } from '@/shared/tickets'

/** Строки, одинаковые для обеих версий или свои для каждой. */
export type Lines = string[] | ((version: RosVersion) => string[])

/**
 * Заявка - данные: какой была сеть, что в ней сломали, какие пакеты должны снова пройти.
 * Как именно чинить, движку всё равно: засчитывается любой честный путь.
 */
export interface TicketDef {
  id: TicketId
  /** Сеть до поломки: роутер после этого квеста. */
  base: QuestId
  /** Где такая поломка бывает. Без поля - в обеих версиях. */
  versions?: RosVersion[]
  /** Что испортили. Меняет настройки ровно так, как это сделал бы человек в окнах WinBox. */
  breakIt: (config: RouterConfig, version: RosVersion) => RouterConfig
  /** Что уже известно: ответы человека по телефону, что видно на его экране. Две-четыре строки, без диагноза. */
  known: Lines
  /** Заявка решена, когда снова проходят эти пакеты. До починки хотя бы один из них не проходит. */
  solved: ProbeId[]
  /** Это работало и должно остаться: ремонт не должен сломать остальное. */
  keep: ProbeId[]
  /** Работает, но починено так, что стало хуже: всё разрешили, стёрли защиту. Замечание или null. */
  careless?: (config: RouterConfig, version: RosVersion) => string | null
  /** Подсказки от общей к точной: где искать, на что смотреть, что нажать. */
  hints: (version: RosVersion) => [string, string, string]
  /** Разбор после закрытия. */
  debrief: {
    /** Что было сломано и почему выглядело именно так. */
    cause: string
    /** Как найти это за минуту: по шагам, глазами. */
    path: Lines
    /** Как не допустить снова. */
    prevent: string
    lesson: LessonId
  }
}
