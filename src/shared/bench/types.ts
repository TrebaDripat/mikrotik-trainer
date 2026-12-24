import type { WorkId, WorkPlace } from '@/shared/devops/works'
import type { LessonId } from '@/shared/lessons'

/**
 * Стенд с терминалом и заданиями: общий механизм разделов «Терминал», «Git» и «Кластер».
 * S - состояние стенда (сервер, хранилище Git, кластер): обычные данные, которые переживают JSON.
 * Меняется оно только целиком: новая копия вместо правки на месте.
 */

/** Что вернула строка, набранная в терминале. */
export interface RunResult<S> {
  state: S
  /** Ответ целиком. Цвет - кодами ANSI из ansi.ts, и только когда ответ идёт на экран, а не в файл или трубу. */
  out: string
  /** Код выхода: 0 - получилось. */
  code: number
  /** Команда clear. */
  clear?: true
  /** Команда открыла редактор. */
  edit?: EditFile
}

export interface EditFile {
  path: string
  text: string
  /** Файла ещё нет. */
  fresh: boolean
  /** Писать нельзя: нет прав. */
  locked?: true
  /** От чьего имени открыт: sudo nano сохраняет от root. */
  as?: string
}

/** Выполненная строка: по ней задание понимает, что ученик уже увидел. out - без цвета. */
export interface Ran {
  line: string
  out: string
  code: number
}

export interface Now<S> {
  state: S
  /** Каким всё было, когда шаг начался. */
  before: S
  /** Что набрали с начала шага; последняя строка в конце. */
  ran: Ran[]
}

export interface StepFile {
  path: string
  text: string
  /** Пояснения к строкам: номер с единицы. */
  notes?: { line: number; text: string }[]
}

export interface Step<S> {
  id: string
  /** Что сделать: одна фраза, начинается с глагола. */
  ask: string
  /** Зачем это и что сейчас произойдёт. Одна-три фразы. */
  why: string
  /** Команды-подсказки по порядку: щелчок вставляет их в строку ввода. Засчитывается любой способ с тем же итогом. */
  commands?: string[]
  /** Файл, который на этом шаге пишут в редакторе: его можно вставить готовым. */
  file?: StepFile
  /** Сделано ли. Смотри на состояние или на то, что ученик увидел в ответе, а не на буквы команды. */
  done: (now: Now<S>) => boolean
  /** Что он только что увидел и что это значит. Показывается сразу после шага. */
  saw: string
  /** Сделано не то: короткая реплика или null. */
  slip?: (now: Now<S>) => string | null
}

/** Учимся по шагам. */
export interface LearnDef<S> {
  id: WorkId
  kind: 'learn'
  /** Где мы и зачем это нужно: две-три фразы перед первым шагом. */
  intro: string
  start: () => S
  steps: Step<S>[]
  /** Что унести с собой: две-четыре фразы. */
  outro: string[]
}

export interface Check<S> {
  /** «Главная страница открывается». Говорит, что видно снаружи, и не выдаёт причину. */
  text: string
  ok: (state: S) => boolean
}

/** Уже сломано. Как именно чинить, механизму всё равно: решают проверки. */
export interface FixDef<S> {
  id: WorkId
  kind: 'fix'
  start: () => S
  /** Что уже известно: две-четыре строки, без диагноза. */
  known: string[]
  /** До починки хотя бы одна не проходит, после эталонного ремонта проходят все. */
  checks: Check<S>[]
  /** Работает, но починено так, что стало хуже (chmod 777, стёртые данные): замечание или null. */
  careless?: (state: S, start: S) => string | null
  /** От общей к точной: где искать, на что смотреть, что сделать. */
  hints: [string, string, string]
  debrief: {
    cause: string
    /** Как найти это за минуту: по шагам, с командами. */
    path: string[]
    prevent: string
    lesson: LessonId
  }
  /** Эталонный ремонт: его прогоняет тест. */
  solution: Move[]
}

/** Действие без экрана: строка терминала или запись файла в редакторе. */
export type Move = string | { write: string; text: string; /** От чьего имени, если через sudo. */ as?: string }

export type WorkDef<S> = LearnDef<S> | FixDef<S>

/** Справка по команде для строки «Разбор команды». */
export interface Manual {
  /** Что делает: «показывает, сколько места на дисках». С маленькой буквы, без точки. */
  about: string
  /** Ключи: '-h': 'размеры в понятных единицах'. */
  flags?: Record<string, string>
  /** Ключи, после которых стоит значение: -n 20, -p 8080:80, --name web. */
  takes?: string[]
  /** Подкоманды: status у systemctl, commit у git, compose у docker. */
  sub?: Record<string, Manual>
  /** Что значат остальные слова по порядку; последнее повторяется. */
  args?: string[]
}

export interface BenchConfig<S> {
  /** Раздел, чьи задания здесь живут. */
  place: WorkPlace
  /** Стенд без задания: на нём можно делать что угодно. */
  free: () => S
  run: (state: S, line: string) => RunResult<S>
  /** Приглашение: deploy@shop-1:~$ */
  prompt: (state: S) => string
  /** Чем можно продолжить последнее слово: слова целиком. */
  complete?: (state: S, line: string) => string[]
  /** Записать файл из редактора. */
  save?: (state: S, path: string, text: string, as?: string) => RunResult<S>
  manuals: Record<string, Manual>
  defs: WorkDef<S>[]
}
