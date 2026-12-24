import type { WorkId } from '@/shared/devops/works'
import type { LessonId } from '@/shared/lessons'

/**
 * Содержание шпаргалки - это данные, экран их только рисует.
 *
 * В строке команды «служба=shop-api» - место, куда подставляют своё: слева подпись, справа пример.
 * В куске ответа «…» обводит то, куда смотреть. В самих командах и ответах ёлочек не бывает, поэтому путаницы нет.
 * В остальных текстах разметка обычная: `код` и [[слово из словаря]].
 */

// ---------- команды ----------

export const PROGRAMS = [
  { id: 'linux', title: 'Linux' },
  { id: 'systemd', title: 'Службы' },
  { id: 'net', title: 'Сеть' },
  { id: 'git', title: 'Git' },
  { id: 'docker', title: 'Docker' },
  { id: 'compose', title: 'Compose' },
  { id: 'kubectl', title: 'kubectl' },
  { id: 'terraform', title: 'Terraform' },
  { id: 'ansible', title: 'Ansible' },
] as const
export type ProgramId = (typeof PROGRAMS)[number]['id']

/** Дело: что человек хочет узнать или сделать и какой строкой это делают. */
export interface CommandCard {
  id: string
  /** Дело словами человека: «Кто занял диск». */
  task: string
  program: ProgramId
  run: string
  /** Соседние строки: следующий шаг или тот же вопрос с другой стороны. */
  more?: { text: string; run: string }[]
  /** Что значит каждое слово и ключ, из всех строк карточки. */
  parts: [word: string, text: string][]
  /** Кусок настоящего ответа. */
  screen?: string[]
  /** На что смотреть в ответе. */
  look: string
  /** Чем команда опасна. Только для тех, что и правда могут навредить. */
  care?: string
  /** Синонимы: какими словами это ещё ищут. */
  words: string
  lesson: LessonId
  /** Команда run работает на учебном сервере: рядом появится «В терминал». */
  open?: true
}

export interface CommandGroup {
  title: string
  cards: CommandCard[]
}

// ---------- ошибки ----------

export interface Symptom {
  id: string
  /** Как ошибку узнают: главные слова из неё, дословно. */
  name: string
  /** То же по-человечески, в пять слов. */
  gist: string
  /** Как она выглядит на экране или в журнале. */
  screen: string[]
  means: string
  /** Отчего бывает, самое частое сверху. */
  causes: string[]
  /** Что сделать первым делом. */
  first: { text: string; run: string; open?: true }
  /** Чего не делать: популярный совет, от которого хуже. */
  care?: string
  lesson: LessonId
  /** Поломка или задание, где это чинят руками. */
  work?: WorkId
  /** Постоянные куски ошибки малыми буквами: по ним узнаётся вставленная строка журнала. */
  signs: string[]
  words: string
}

export interface SymptomGroup {
  title: string
  items: Symptom[]
}

// ---------- похожее и разное ----------

export interface Side {
  name: string
  text: string
  when: string
}

export interface Pair {
  id: string
  sides: [Side, Side]
  /** Разница одной фразой. */
  gist: string
  /** На чём путаются. */
  trap: string
  lesson: LessonId
}

// ---------- таблицы и чек-листы ----------

export interface RefTable {
  id: string
  title: string
  note?: string
  head: string[]
  rows: string[][]
  /** Колонки с кодами, путями и числами: печатаются моноширинно. */
  mono: number[]
}

export interface Checklist {
  id: string
  title: string
  about: string
  items: string[]
}
