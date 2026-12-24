import type { RosVersion } from '@/core/router/types'
import type { Section as CheatsheetSection } from '@/modules/cheatsheet/store'
import type { DevDemoId } from '@/modules/devops/demos/ids'
import type { ScenarioId } from '@/modules/packets/scenarios/types'
import type { StandSection } from '@/modules/subnets/slice'
import type { LineId, NotesSection, WorkId } from '@/shared/devops/works'
import type { LessonId } from '@/shared/lessons'
import type { QuestId } from '@/shared/quests'
import type { TicketId } from '@/shared/tickets'
import type { DemoId } from './demos'

/**
 * Урок - это данные. Страница рисует его одинаково для всех тем, поэтому автору остаются смысл и слова.
 *
 * Разметка в любой строке:
 *   `Bridge > Ports`      слова из WinBox: выделены, « > » рисуется дорогой по меню
 *   `df -h`               в направлении DevOps обратные кавычки - команда, файл, ключ: моноширинная плашка
 *   **важно**             смысловое ударение, не чаще одного на абзац
 *   [[vlan]]              слово из словаря: по щелчку короткое объяснение
 *   [[vlan|виртуальные провода]]   то же, но своим текстом
 *   192.168.88.1/24       IP-адреса рисуются плашками сами, кавычки не нужны
 */
export interface Lesson {
  id: LessonId
  /** Ситуация из жизни, из которой вырастает вопрос урока: одна-три фразы, люди и вещи, без терминов. */
  situation: string
  /** «Если коротко»: ответ на вопрос урока одной-двумя фразами. */
  short: string
  /** «Что это»: предмет, а не определение. С чем его сравнить в быту, из чего он состоит. */
  what: Block[]
  /** «Почему так»: какую беду этим лечили, что было бы без него, почему сделали именно так. */
  why: Block[]
  /** «Как это работает»: по порядку, с живой картинкой. */
  how: Block[]
  /** «Где это в WinBox». Урок не про роутер - поля нет. */
  winbox?: WinboxPlace[]
  /** «Команды и файлы»: чем это делают на настоящем сервере. Только в направлении DevOps. */
  commands?: CommandPlace[]
  /** «На чём спотыкаются»: что видно, отчего это и что делать. */
  mistakes: Mistake[]
  /** «Запомни»: две-четыре фразы, которые стоит унести с собой. */
  remember: string[]
  /** «Теперь руками»: куда пойти в этом приложении и что там сделать. */
  practice: Practice[]
  /** «Проверь себя»: три-пять вопросов на понимание, а не на память. */
  quiz: Question[]
}

export type Block =
  /** Абзац. */
  | string
  | { kind: 'list'; items: string[] }
  /** Нумерованный список: порядок важен. */
  | { kind: 'steps'; items: string[] }
  | { kind: 'table'; head: string[]; rows: string[][] }
  /** Две вещи рядом: было и стало, свитч и роутер. */
  | { kind: 'versus'; left: VersusSide; right: VersusSide }
  /** Спокойная врезка: оговорка, исключение, «в жизни бывает иначе». */
  | { kind: 'note'; text: string }
  /** Что видно на экране: ответ ping, строки журнала, окно Windows. Текст моноширинный, как есть. */
  | { kind: 'screen'; title: string; lines: string[] }
  /** Живая картинка из папки demos своего направления. */
  | { kind: 'demo'; id: DemoId | DevDemoId; caption: string }
  /** Файл целиком или его кусок: Dockerfile, YAML, скрипт. Пояснения стоят у строк: номер строки с единицы. */
  | { kind: 'code'; title: string; lines: string[]; notes?: { line: number; text: string }[] }
  /** Сценарий из «Теории пакетов» прямо в уроке: посылки летят по шагам. */
  | { kind: 'scenario'; id: ScenarioId; caption: string }
  /** Расставить по порядку. items записаны сразу в верном порядке, перемешает их сама страница. */
  | { kind: 'order'; ask: string; items: string[]; why: string }
  /** Разложить по двум-трём полкам. bin - номер полки в bins. */
  | { kind: 'sort'; ask: string; bins: string[]; items: { text: string; bin: number; why: string }[] }
  /** Найти нужную строку среди похожих: в журнале, в таблице маршрутов, в правилах. right - её номер с нуля. */
  | { kind: 'pick'; ask: string; title: string; lines: string[]; right: number; why: string }
  /** Карточки «вопрос - ответ»: ответ виден по щелчку. */
  | { kind: 'cards'; items: { front: string; back: string }[] }

export interface VersusSide {
  title: string
  lines: string[]
}

export interface WinboxPlace {
  /** Что здесь делают: «Посмотреть, кому какой адрес выдан». */
  task: string
  /** Дорога в меню; строки одинаковы - пиши одну в both. */
  path: { both: string } | { v6: string; v7: string }
  /** Поле, вкладка или колонка и что в них. */
  note?: string
  /** Окно тренажёра, если оно там есть: рядом появится кнопка. */
  open?: { windowId: string; tabId?: string; version?: RosVersion }
}

export interface CommandPlace {
  /** Что этим узнают или делают: «Посмотреть, кто занял диск». */
  task: string
  /** Где набирают. file - это не команда, а строки файла, его имя в title. */
  where: 'server' | 'laptop' | 'cluster' | 'file'
  /** Имя файла для where: 'file'. */
  title?: string
  /** Строки как есть, без разметки. */
  run: string[]
  /** На что смотреть в ответе. */
  note?: string
  /** Учебный терминал умеет эту команду: рядом появится кнопка «В терминал». */
  open?: true
}

export interface Mistake {
  /** Что видит человек или админ. */
  see: string
  /** Отчего это. */
  because: string
  /** Что сделать. */
  fix: string
}

export type Practice = { text: string } & (
  | { to: 'scenario'; id: ScenarioId }
  | { to: 'stand'; id: StandSection }
  | { to: 'quest'; id: QuestId }
  | { to: 'ticket'; id: TicketId }
  | { to: 'cheatsheet'; id: CheatsheetSection }
  /** Задание или поломка направления DevOps: терминал, Git, конвейер, кластер, дежурство. */
  | { to: 'work'; id: WorkId }
  /** Стенд раздела «Конвейер» без задания. */
  | { to: 'line'; id: LineId }
  /** Раздел шпаргалки DevOps. */
  | { to: 'notes'; id: NotesSection }
)

export interface Question {
  ask: string
  /** Три-четыре варианта. why отвечает на каждый: почему верно или какая путаница за ним стоит. */
  options: { text: string; why: string }[]
  /** Номер верного варианта с нуля. Порядок на экране другой: страница перемешивает варианты сама. */
  right: number
}
