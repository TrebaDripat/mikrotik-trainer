import type { CollectionKey, RosVersion, RouterConfig } from '@/core/router/types'
import type { RouterRuntime } from '@/core/router/runtime'
import type { QuestId } from '@/shared/quests'
import type { WbMessage, WbWindow } from '@/store/winbox'

/**
 * Язык описания WinBox. Окна, диалоги, мастера и квесты - это данные в папках config и quests,
 * рисует их папка ui, а поведение одно на всех и живёт в engine/actions.ts.
 *
 * Подписи внутри макета (label, title, options) - на английском, как в настоящем WinBox.
 * Пояснения (hint, diff, stub, winbox4, text, tip) - простым русским языком.
 */
export interface Ctx {
  config: RouterConfig
  runtime: RouterRuntime
  version: RosVersion
}

/** Имена значков; рисует их ui. */
export type WbIcon =
  | 'quickset' | 'capsman' | 'interfaces' | 'wireless' | 'wireguard' | 'bridge' | 'ppp' | 'switch' | 'mesh' | 'ip' | 'ipv6' | 'mpls'
  | 'routing' | 'system' | 'queues' | 'files' | 'log' | 'radius' | 'tools' | 'terminal' | 'dot1x' | 'partition' | 'supout' | 'manual'
  | 'newwinbox' | 'exit'
  | 'row-ether' | 'row-bridge' | 'row-vlan' | 'row-wifi' | 'row-address' | 'row-route' | 'row-lease' | 'row-accept' | 'row-drop' | 'row-nat' | 'row-plain'

// ---------- меню ----------

export interface MenuItem {
  /** Последняя часть адреса цели: menu:ip, menu:ip.firewall. */
  id: string
  label: string
  icon?: WbIcon
  opens?: { window: string } | { dialog: string }
  children?: MenuItem[]
  /** Раздел не входит в тренажёр: что там лежит в жизни. */
  stub?: string
  /** Чем этот пункт отличается от другой версии RouterOS. */
  diff?: string
}

// ---------- окна со списками ----------

export interface ColumnDef {
  id: string
  label: string
  /** Начальная ширина в пикселях. */
  width: number
  align?: 'right'
  versions?: RosVersion[]
}

export interface Row {
  /** id записи без символа «/»: на него ссылаются цели квестов. */
  id: string
  flags?: string
  /** Комментарий: отдельная строка «;;; текст» над записью. */
  comment?: string
  disabled?: boolean
  /** Красная строка: запись есть, но работать не может. */
  invalid?: boolean
  icon?: WbIcon
  cells: Record<string, string>
}

export type Outcome = RouterConfig | { error: string }

export type ButtonRun =
  | { window: string; tab?: string }
  | { dialog: string; arg?: string }
  | { wizard: string }
  /** Меняет настройки; rowId - выделенная строка. */
  | { apply: (ctx: Ctx, rowId: string | null) => Outcome }
  /** Кнопка есть в WinBox, но в тренажёре не нужна. */
  | { stub: string }

export interface ListButton {
  id: string
  label: string
  run: ButtonRun
  /** Без выделенной строки кнопка серая. */
  needsRow?: boolean
  versions?: RosVersion[]
  hint?: string
}

export interface ListDef {
  columns: ColumnDef[]
  rows: (ctx: Ctx) => Row[]
  /** Кнопка «+»: сразу диалог или выпадающий список. Без add кнопки нет. */
  add?: { dialog: string; arg?: string } | { menu: { id: string; label: string; run: ButtonRun; versions?: RosVersion[] }[] }
  /** Двойной щелчок по строке. */
  open?: (rowId: string, ctx: Ctx) => { dialog: string; itemId: string } | null
  /** Где лежат записи: включает стандартные кнопки «-», галочку, крестик и комментарий. */
  collection?: CollectionKey
  /** Почему с этой строкой так нельзя (текст ошибки WinBox) или null. */
  refuse?: (rowId: string, operation: 'remove' | 'disable', ctx: Ctx) => string | null
  /** Такие записи не выключаются: галочки и крестика над списком нет. */
  alwaysOn?: boolean
  /** Список постоянный: записи меняют, но не добавляют и не удаляют. Кнопки «-» нет. */
  fixed?: boolean
  /** Правила firewall перетаскивают мышкой. */
  reorder?: boolean
  buttons?: ListButton[]
  /** Что написать в пустом списке: подсказка ученику. */
  empty?: string
}

export interface TabDef {
  id: string
  label: string
  versions?: RosVersion[]
  list?: ListDef
  /** Вкладка есть, но в тренажёре пустая: что там лежит в жизни. У вкладки со списком - подсказка, когда на неё навели. */
  stub?: string
  diff?: string
}

export interface WindowDef {
  id: string
  title: string | ((ctx: Ctx) => string)
  size: { w: number; h: number }
  /** У окна-инструмента вкладок нет: пустой список. */
  tabs: TabDef[]
  tool?: ToolDef
  versions?: RosVersion[]
  /** Что это за окно, одной-двумя фразами. */
  about: string
  diff?: string
  /** Окно с тем же смыслом в другой версии: при переключении v6/v7 откроется вместо этого (wireless и wifi). */
  counterpart?: string
  /** Какая его вкладка отвечает какой здешней: Security Profiles и Security. Остальные откроются на первой. */
  counterpartTabs?: Record<string, string>
  /** Где то же самое в WinBox 4. */
  winbox4?: string
}

// ---------- окна-инструменты: Ping, Torch ----------

/**
 * Сверху поля, справа Start и Stop, внизу таблица, строки которой появляются по одной.
 * Описание говорит, что покажет роутер, а запускает, крутит и останавливает всё движок (engine/tool.ts и ui/ToolWindow.tsx).
 */
export interface ToolDef {
  fields: FieldDef[]
  /** Что стоит в полях, когда окно открыли. */
  create: (ctx: Ctx) => Draft
  /** Почему с такими полями не запустить; null - можно. */
  refuse?: (draft: Draft, ctx: Ctx) => WbMessage | null
  columns: ColumnDef[]
  /** Пауза между строками, мс. */
  pause: number
  /** Что после последней строки: закончить, начать новый круг и дописывать (Ping) или обновлять те же строки (Torch). */
  after: 'stop' | 'repeat' | 'refresh'
  /** Все строки одного круга при таких полях и таком роутере. Круги считаем с нуля; пустой круг останавливает repeat. */
  rows: (draft: Draft, ctx: Ctx, turn: number) => Row[]
  /** Ячейки итога под таблицей; rows - то, что уже на экране. */
  summary: (rows: Row[]) => string[]
  /** Что сделать, пока не нажали Start. */
  empty: string
  /** Инструмент отработал, а показать нечего: что это значит. */
  nothing: string
}

/** Поля окна-инструмента лежат в его draft, здесь же - идёт ли он и который это запуск. */
export interface ToolRunState {
  running?: boolean
  run?: number
}

// ---------- диалоги ----------

export type Draft = Record<string, unknown>

export interface Option {
  value: string
  label: string
}

interface FieldBase<D> {
  key: keyof D & string
  label: string
  /** Пояснение поля простыми словами: что это и что обычно пишут. */
  hint: string
  versions?: RosVersion[]
  diff?: string
  /** Поле видно только при таких значениях остальных. */
  when?: (draft: D, ctx: Ctx) => boolean
  readOnly?: boolean | ((draft: D, ctx: Ctx) => boolean)
}

interface Optional {
  /** Поле закрыто (серое), пока его не открыли; пустая строка или null - закрыто. */
  optional?: boolean
  /** Есть квадратик «!» (НЕ). Включённые отрицания лежат в draft.not: string[]. */
  negate?: boolean
}

/** Строка. В черновике - string. */
export interface TextField<D = Draft> extends FieldBase<D>, Optional {
  kind: 'text'
  /** Пароль: WinBox прячет его звёздочками, глазок показывает. */
  secret?: boolean
  suffix?: string
}

/** Выпадающий список. В черновике - string (value варианта), пустая строка - не выбрано. */
export interface SelectField<D = Draft> extends FieldBase<D>, Optional {
  kind: 'select'
  options: (ctx: Ctx, draft: D) => Option[]
}

/** Одна галочка. В черновике - boolean. */
export interface CheckField<D = Draft> extends FieldBase<D> {
  kind: 'check'
}

/** Группа галочек. В черновике - string[]. */
export interface ChecksField<D = Draft> extends FieldBase<D>, Optional {
  kind: 'checks'
  options: Option[]
}

/** Несколько значений, по строке на каждое, стрелка вниз добавляет строку: Tagged, Servers. В черновике - string[]. */
export interface MultiField<D = Draft> extends FieldBase<D> {
  kind: 'multi'
  /** Без options это несколько текстовых строк. */
  options?: (ctx: Ctx, draft: D) => Option[]
}

/** Серое поле только для чтения. */
export interface InfoField<D = Draft> {
  kind: 'info'
  key: string
  label: string
  hint?: string
  versions?: RosVersion[]
  when?: (draft: D, ctx: Ctx) => boolean
  value: (draft: D, ctx: Ctx, itemId: string | null) => string
}

/** Поле, которое в WinBox есть, а в тренажёре только показывается закрытым: по щелчку читают hint. */
export interface ClosedField {
  kind: 'closed'
  key: string
  label: string
  hint: string
  versions?: RosVersion[]
}

export interface DividerField {
  kind: 'divider'
  key: string
  versions?: RosVersion[]
}

export type FieldDef<D = Draft> = TextField<D> | SelectField<D> | CheckField<D> | ChecksField<D> | MultiField<D> | InfoField<D> | ClosedField | DividerField

export interface DialogTab<D = Draft> {
  id: string
  label: string
  versions?: RosVersion[]
  fields?: FieldDef<D>[]
  stub?: string
}

export interface DialogButton<D = Draft> {
  id: string
  label: string
  versions?: RosVersion[]
  hint?: string
  /** Меняет настройки. close: закрыть диалог после успеха. */
  run: { apply: (ctx: Ctx, draft: D, itemId: string | null) => Outcome; close?: boolean } | { stub: string }
  enabled?: (ctx: Ctx, draft: D, itemId: string | null) => boolean
}

export interface DialogDef<D = Draft> {
  id: string
  title: (draft: D, ctx: Ctx, itemId: string | null) => string
  /** Ширина левой части с полями. */
  width?: number
  tabs: DialogTab<D>[]
  /** Черновик новой записи: значения по умолчанию, как в WinBox. arg - вариант из списка «+». */
  create?: (ctx: Ctx, arg?: string) => D
  /** Черновик существующей записи или null, если её уже нет. */
  load?: (itemId: string, ctx: Ctx) => D | null
  /** Английский текст ошибки, как в WinBox, или null. */
  validate?: (draft: D, ctx: Ctx, itemId: string | null) => string | null
  /** Записать черновик. Возвращает новые настройки и id записи. */
  save: (draft: D, ctx: Ctx, itemId: string | null) => { config: RouterConfig; itemId: string }
  /** Даёт кнопки Disable, Comment, Copy, Remove. */
  collection?: CollectionKey
  /** Каких из них у этой записи в WinBox нет: гнездо не скопируешь, профиль с паролем не выключишь. */
  without?: (itemId: string | null, ctx: Ctx) => ('disable' | 'copy' | 'remove')[]
  /** Динамическую запись (флаг D) менять нельзя: вместо OK, Cancel, Apply остаётся OK. */
  locked?: (itemId: string, ctx: Ctx) => boolean
  buttons?: DialogButton<D>[]
  /** Чем это окно отличается от обычного OK, Cancel, Apply: другая подпись (Yes, No) или false, если кнопки нет. */
  standard?: Partial<Record<'ok' | 'cancel' | 'apply', string | false>>
  /** Ячейки строки состояния внизу: enabled, running, slave ... */
  status?: (draft: D, ctx: Ctx, itemId: string | null) => string[]
  about: string
  winbox4?: string
}

// ---------- мастер (DHCP Setup) ----------

export interface WizardPage<D = Draft> {
  id: string
  /** Фраза над полем, по-английски, как в WinBox. */
  text: string
  field: Exclude<FieldDef<D>, DividerField | ClosedField | InfoField<D>>
  when?: (draft: D, ctx: Ctx) => boolean
  /** Подставить значения, когда ученик пришёл на эту страницу кнопкой Next. */
  enter?: (draft: D, ctx: Ctx) => D
  validate?: (draft: D, ctx: Ctx) => string | null
}

export interface WizardDef<D = Draft> {
  id: string
  title: string
  create: (ctx: Ctx) => D
  pages: WizardPage<D>[]
  finish: (draft: D, ctx: Ctx) => RouterConfig
  doneText: string
  about: string
}

// ---------- квесты ----------

/** Всё, по чему квест решает, какой шаг сейчас. */
export interface Snapshot extends Ctx {
  windows: WbWindow[]
  openMenu: string | null
  openAddMenu: string | null
  safeMode: boolean
  confirmed: ReadonlySet<string>
}

export type StepAction =
  | { do: 'click' }
  | { do: 'dblclick' }
  | { do: 'type'; value: string }
  /** value варианта из списка */
  | { do: 'select'; value: string }
  /** Галочка; option - одна из группы (ChecksField). */
  | { do: 'check'; value: boolean; option?: string }
  /** Несколько значений поля MultiField. */
  | { do: 'multi'; values: string[] }
  /** Перетащить строку выше строки before. */
  | { do: 'drag'; before: string }
  /** Прочитать и нажать «Понятно». */
  | { do: 'look' }

export interface QuestStep {
  /** Уникален внутри квеста. */
  id: string
  /** Что сделать, повелительно и коротко: «Выбери Chain: srcnat». */
  title: string
  /** Что это значит и зачем, простыми словами. */
  text: string
  /** Частая ошибка или полезная мелочь. */
  tip?: string
  /** Адрес элемента (см. engine/targets.ts). Если он не на экране, движок сам подсветит дорогу к нему. */
  target: string | ((s: Snapshot) => string)
  action: StepAction | ((s: Snapshot) => StepAction)
  /** stepId - полный id шага: по нему проверяют, нажато ли «Понятно» (s.confirmed). */
  done: (s: Snapshot, stepId: string) => boolean
  /**
   * Другой заголовок, пока шаг ведёт к записи, созданной с ошибкой. text и tip тогда не показываем:
   * они про новую запись, а что исправить, говорит mistake этапа.
   */
  instead?: (s: Snapshot) => string | null
}

export interface QuestStage {
  id: string
  title: string
  /** Зачем этот этап. */
  why: string
  /** Этап пройден, когда так настроен роутер. Без goal - когда пройдены все его шаги. */
  goal?: (ctx: Ctx) => boolean
  /** Что пошло не так, если запись создана с ошибкой: текст для ученика или null. */
  mistake?: (ctx: Ctx) => string | null
  steps: QuestStep[]
}

export interface QuestDef {
  id: QuestId
  version: RosVersion
  /** Что делаем и зачем: два-три предложения. */
  intro: string
  stages: QuestStage[]
  /** Что получилось и что запомнить. */
  outro: string[]
  /** Таблица «где это в v6 и где в v7», показывается после квеста. */
  compare?: { task: string; v6: string; v7: string }[]
}
