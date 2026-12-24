import type { WorkId } from '@/shared/devops/works'
import type { LessonId } from '@/shared/lessons'

/**
 * Происшествие на дежурстве - данные: как ведут себя графики, что пишут программы, что можно сделать и чем это кончится.
 * Время считается минутами от начала беды: t = 0 - сломалось, t < 0 - ещё всё хорошо.
 */
export type SignalId = 'rps' | 'errors' | 'p50' | 'p95' | 'cpu' | 'memory' | 'disk' | 'connections' | 'queue'

/** Что уже сделал дежурный: id действия - минута, когда оно подействовало. */
export interface World {
  done: Partial<Record<string, number>>
}

export interface Signal {
  id: SignalId
  /** Чей это график: api, db, worker, web, cache. */
  of: string
  /**
   * Чистое значение в минуту t. Дрожание добавит движок. В world - только то, что к минуте t уже подействовало:
   * сделанное позже прошлого на графике не меняет.
   */
  value: (t: number, world: World) => number
  /** Граница, за которой плохо: рисуется линией. Если в спокойное время значение выше неё, плохо - провалиться под неё. */
  limit?: number
}

/** Строки журнала: одна запись может повторяться. */
export interface LogLine {
  /** web, api, worker, db, cache, kernel. */
  service: string
  level: 'info' | 'warning' | 'error'
  /** Текст точно такой, какой пишет настоящая программа, но без даты и времени: их ставит экран по часам смены. */
  text: string
  /** С какой минуты и как часто; без every - один раз. */
  from: number
  every?: number
  /** Пока это не так, строки нет. Строка без every появится один раз, как только условие выполнится. */
  when?: (t: number, world: World) => boolean
}

export interface Change {
  /** За сколько минут до начала беды; 0 - в ту же минуту. */
  before: number
  text: string
}

export interface Action {
  id: string
  /** «Откатить api на 1.4.2». */
  label: string
  /** fix - лечит, relief - выигрывает время, nothing - не помогает, harm - делает хуже. */
  effect: 'fix' | 'relief' | 'nothing' | 'harm'
  /** Сколько минут занимает. */
  minutes: number
  /** Что вышло и почему: одна-две фразы, показываются сразу после. */
  says: string
}

export interface Question {
  ask: string
  /** Порядок на экране другой: варианты перемешивает он сам. */
  options: { text: string; why: string }[]
  right: number
}

export interface Incident {
  id: WorkId
  /** Который час, когда зазвонил телефон: 02:47. */
  clock: string
  /** Сколько минут беда шла до звонка. */
  alertAt: number
  /** Обстановка: ночь или день, что сегодня происходит. Одна-две фразы. */
  intro: string
  /** Что видят люди: одна фраза глазами покупателя. */
  people: string
  signals: Signal[]
  logs: LogLine[]
  /** Что меняли за последние сутки. Одно из этого часто и есть причина, но не всегда. */
  changes: Change[]
  /** Пять-семь действий вперемешку: верные, бесполезные и вредные. */
  actions: Action[]
  /** Работа вернулась. */
  recovered: (t: number, world: World) => boolean
  /** Сколько заказов в минуту теряется, пока плохо. */
  lost: (t: number, world: World) => number
  cause: Question
  prevent: Question
  debrief: {
    /** Что случилось на самом деле: связный рассказ на три-пять фраз. */
    story: string
    /** Как это увидеть за минуту: куда смотреть и что там было. */
    path: string[]
    lesson: LessonId
  }
}
