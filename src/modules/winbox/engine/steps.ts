import type { Item, RosVersion } from '@/core/router/types'
import type { QuestId } from '@/shared/quests'
import type { Ctx, QuestDef, QuestStage, QuestStep, Snapshot, StepAction } from './types'

/**
 * Кирпичики квестов. Каждая функция собирает шаг: что подсветить, какое действие его закрывает
 * и как понять, что он сделан. Автору квеста остаются тексты и значения.
 */
export interface StepText {
  title: string
  text: string
  tip?: string
}

const hostWindow = (s: Snapshot, host: 'dialog' | 'wizard', defId: string) => s.windows.find((w) => w.key === `${host}:${defId}`)
const draftOf = (s: Snapshot, host: 'dialog' | 'wizard', defId: string) => hostWindow(s, host, defId)?.draft ?? {}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const targetOf = (step: QuestStep, s: Snapshot): string => (typeof step.target === 'function' ? step.target(s) : step.target)
const actionOf = (step: QuestStep, s: Snapshot): StepAction => (typeof step.action === 'function' ? step.action(s) : step.action)

/** Открыть диалог щелчком: по «+», варианту списка «+» или кнопке. Дорогу через меню и вкладки движок покажет сам. */
export function open(target: string, dialogId: string, texts: StepText): QuestStep {
  return { id: `open-${dialogId}`, ...texts, target, action: { do: 'click' }, done: (s) => hostWindow(s, 'dialog', dialogId) !== undefined }
}

/** Открыть запись двойным щелчком по строке. */
export function openByRow(target: string | ((s: Snapshot) => string), dialogId: string, itemId: string, texts: StepText): QuestStep {
  return { id: `open-${dialogId}`, ...texts, target, action: { do: 'dblclick' }, done: (s) => hostWindow(s, 'dialog', dialogId)?.itemId === itemId }
}

/** Любой щелчок со своим признаком готовности. */
export function press(id: string, target: string | ((s: Snapshot) => string), done: (s: Snapshot) => boolean, texts: StepText): QuestStep {
  return { id, ...texts, target, action: { do: 'click' }, done }
}

/**
 * Поле с нужным значением. Если WinBox уже подставил правильное, ученик всё равно видит пояснение
 * и нажимает «Понятно»: ни одно поле не проскакивает молча.
 */
function field(host: 'dialog' | 'wizard', defId: string, key: string, value: unknown, texts: StepText, action: QuestStep['action'], accept: (now: unknown) => boolean = (now) => same(now, value)): QuestStep {
  const right = (s: Snapshot) => accept(draftOf(s, host, defId)[key])
  return {
    id: `${defId}.${key}`,
    ...texts,
    target: `${host === 'dialog' ? 'dlg' : 'wiz'}:${defId}/field:${key}`,
    action: (s) => (right(s) ? { do: 'look' } : typeof action === 'function' ? action(s) : action),
    done: (s, stepId) => right(s) && ((hostWindow(s, host, defId)?.touched.includes(key) ?? false) || s.confirmed.has(stepId)),
  }
}

/** Вписать текст. accept - если годится не только точное значение (например, свой пароль). */
export const type = (dialogId: string, key: string, value: string, texts: StepText, accept?: (now: string) => boolean): QuestStep =>
  field('dialog', dialogId, key, value, texts, { do: 'type', value }, accept && ((now) => typeof now === 'string' && accept(now)))

/**
 * Подсказанное значение или своё. Шаг проверяется после каждой буквы, поэтому начало подсказки пока не засчитываем:
 * иначе подсветка убежит к следующему полю посреди слова. Законченное слово вроде Home оставляют кнопкой «Понятно».
 */
export function typeOwn(dialogId: string, key: string, suggestion: string, texts: StepText, accept: (now: string) => boolean): QuestStep {
  const isStart = (now: string) => now !== suggestion && suggestion.startsWith(now)
  const isScrap = (now: string) => isStart(now) && /\w/.test(suggestion[now.length] ?? '')
  const step = type(dialogId, key, suggestion, texts, (now) => accept(now) && !isScrap(now))
  return { ...step, done: (s, stepId) => step.done(s, stepId) && (s.confirmed.has(stepId) || !isStart(String(draftOf(s, 'dialog', dialogId)[key] ?? ''))) }
}

/** Выбрать из списка. value - значение варианта (для интерфейсов это id). accept - если годится не только оно. */
export const choose = (dialogId: string, key: string, value: string, texts: StepText, accept?: (now: string) => boolean): QuestStep =>
  field('dialog', dialogId, key, value, texts, { do: 'select', value }, accept && ((now) => typeof now === 'string' && accept(now)))

/** Поставить или снять одиночную галочку. */
export const tick = (dialogId: string, key: string, value: boolean, texts: StepText): QuestStep => field('dialog', dialogId, key, value, texts, { do: 'check', value })

/** Набор галочек группы: в итоге должны стоять ровно options. */
export const tickAll = (dialogId: string, key: string, options: string[], texts: StepText): QuestStep => {
  const now = (s: Snapshot) => (draftOf(s, 'dialog', dialogId)[key] as string[] | undefined) ?? []
  return field(
    'dialog', dialogId, key, options, texts,
    (s) => {
      const missing = options.find((option) => !now(s).includes(option))
      const extra = now(s).find((option) => !options.includes(option))
      return { do: 'check', option: missing ?? extra ?? '', value: missing !== undefined }
    },
    (value) => Array.isArray(value) && value.length === options.length && options.every((option) => value.includes(option)),
  )
}

/** Несколько значений в поле со стрелками (Tagged, Servers). Порядок не важен. */
export const many = (dialogId: string, key: string, values: string[], texts: StepText): QuestStep =>
  field('dialog', dialogId, key, values, texts, { do: 'multi', values }, (now) => Array.isArray(now) && now.length === values.length && values.every((value) => now.includes(value)))

/** Нажать OK. Этап закрывается по своему goal, поэтому сам шаг выполненным не бывает. */
export const ok = (dialogId: string, texts: StepText): QuestStep => ({ id: `${dialogId}.ok`, ...texts, target: `dlg:${dialogId}/btn:ok`, action: { do: 'click' }, done: () => false })

/** Просто посмотреть и нажать «Понятно». */
export const look = (id: string, target: string | ((s: Snapshot) => string), texts: StepText): QuestStep => ({ id, ...texts, target, action: { do: 'look' }, done: (s, stepId) => s.confirmed.has(stepId) })

/** Поле мастера, которое надо поменять. */
export const wizardType = (wizardId: string, key: string, value: string, texts: StepText): QuestStep => field('wizard', wizardId, key, value, texts, { do: 'type', value })
export const wizardChoose = (wizardId: string, key: string, value: string, texts: StepText): QuestStep => field('wizard', wizardId, key, value, texts, { do: 'select', value })

/** Страница мастера: проверить поле и нажать Next. order - id страниц по порядку, page - текущая. */
export const wizardNext = (wizardId: string, order: string[], page: string, texts: StepText): QuestStep => ({
  id: `${wizardId}.${page}.next`,
  ...texts,
  target: `wiz:${wizardId}/btn:next`,
  action: { do: 'click' },
  done: (s) => {
    const tab = hostWindow(s, 'wizard', wizardId)?.tab
    return tab === 'done' || (tab !== undefined && order.indexOf(tab) > order.indexOf(page))
  },
})

// ---------- шаги, которые смотрят на то, что уже создано ----------

/** Поле, которое обычно и так заполнено верно: пока это так, шаг пройден и «Понятно» не просит. */
export const onlyIfWrong = (step: QuestStep): QuestStep => ({ ...step, done: (s) => actionOf(step, s).do === 'look' })

/** Шаг со значением, которое заранее не известно: id записи, созданной этапом раньше, зависит от того, с какой попытки она получилась. */
export function live(find: (ctx: Ctx) => string | undefined, make: (value: string) => QuestStep): QuestStep {
  const now = (s: Snapshot) => make(find(s) ?? '')
  return { ...make(''), action: (s) => actionOf(now(s), s), done: (s, stepId) => now(s).done(s, stepId) }
}

/** Запись с ошибкой: что сказать ученику и куда вести, чтобы он или кнопка «Показать» её исправили. */
export interface Trouble {
  text: string
  /** Список и запись в нём: win:bridge/ports и port:1. */
  list: string
  id: string
  /** Открыть двойным щелчком или выделить строку и нажать кнопку панели. */
  fix: 'open' | 'enable' | 'remove'
  /** Ошибка в одном поле, а шагов с этим диалогом в этапе нет: подсветка сама проведёт до поля и до OK. */
  field?: { dialog: string; key: string; value: string }
}
export type FindTrouble = (ctx: Ctx) => Trouble | null

/** Текст для mistake этапа. */
export const say = (find: FindTrouble) => (ctx: Ctx): string | null => find(ctx)?.text ?? null

const FIX_TITLE: Record<Trouble['fix'], string> = { open: 'Исправь эту запись', enable: 'Включи эту запись', remove: 'Удали эту запись' }

/** Одно движение к исправлению записи. */
function repair({ list, id, fix, field: wrong }: Trouble, s: Snapshot): { target: string; action: StepAction } {
  if (wrong && hostWindow(s, 'dialog', wrong.dialog)?.itemId === id) {
    const { dialog, key, value } = wrong
    if (draftOf(s, 'dialog', dialog)[key] === value) return { target: `dlg:${dialog}/btn:ok`, action: { do: 'click' } }
    return { target: `dlg:${dialog}/field:${key}`, action: { do: 'type', value } }
  }
  if (fix === 'open') return { target: `${list}/row:${id}`, action: { do: 'dblclick' } }
  const [windowId, tabId] = list.slice('win:'.length).split('/')
  const selected = s.windows.some((w) => w.key === `window:${windowId}` && w.tab === tabId && w.selected === id)
  return { target: `${list}/${selected ? `btn:${fix}` : `row:${id}`}`, action: { do: 'click' } }
}

/** Пока среди записей ученика есть ошибка, шаг ведёт не к своей цели, а к этой записи. */
export const orRepair = (step: QuestStep, find: FindTrouble): QuestStep => {
  const move = (s: Snapshot) => {
    const trouble = find(s)
    return trouble && repair(trouble, s)
  }
  return {
    ...step,
    instead: (s) => {
      const trouble = find(s)
      return trouble && FIX_TITLE[trouble.fix]
    },
    target: (s) => move(s)?.target ?? targetOf(step, s),
    action: (s) => move(s)?.action ?? actionOf(step, s),
  }
}

/**
 * «Создай запись»: add - кнопка «+» или вариант из её списка. Если запись уже есть, но с ошибкой, шаг ведёт к ней.
 * Открытый диалог засчитываем, только когда в нём новая запись или та самая, с ошибкой: иначе ученик переписал бы готовую.
 */
export const create = (add: string, dialogId: string, find: FindTrouble, texts: StepText): QuestStep =>
  orRepair(
    {
      ...open(add, dialogId, texts),
      done: (s) => {
        const w = hostWindow(s, 'dialog', dialogId)
        return w !== undefined && (w.itemId === null || w.itemId === find(s)?.id)
      },
    },
    find,
  )

/**
 * Записи ученика в одном списке: good - верная, trouble - что не так с последней, если верной нет.
 * check возвращает null или текст ошибки, а если чинить надо не двойным щелчком по этой же записи - ещё и как и где.
 */
export function among<T extends Item>(list: string, items: (ctx: Ctx) => T[], check: (item: T, ctx: Ctx) => string | (Pick<Trouble, 'text' | 'fix'> & Partial<Trouble>) | null) {
  const good = (ctx: Ctx): T | undefined => items(ctx).find((item) => !item.disabled && check(item, ctx) === null)
  const trouble: FindTrouble = (ctx) => {
    const last = items(ctx).at(-1)
    if (!last || good(ctx)) return null
    if (last.disabled) return { list, id: last.id, fix: 'enable', text: 'Запись есть, но она выключена, строка серая. Выдели её и нажми синюю галочку.' }
    const wrong = check(last, ctx)
    return wrong === null ? null : { list, id: last.id, ...(typeof wrong === 'string' ? { text: wrong, fix: 'open' } : wrong) }
  }
  return { good, trouble }
}

/** Собирает квест: id шагов становятся уникальными (этап/шаг), повторы внутри этапа нумеруются. */
export function defineQuest(quest: Omit<QuestDef, 'version'> & { id: QuestId; version: RosVersion }): QuestDef {
  return {
    ...quest,
    stages: quest.stages.map((stage): QuestStage => {
      const seen = new Map<string, number>()
      return {
        ...stage,
        steps: stage.steps.map((step) => {
          const n = (seen.get(step.id) ?? 0) + 1
          seen.set(step.id, n)
          return { ...step, id: `${stage.id}/${step.id}${n > 1 ? `#${n}` : ''}` }
        }),
      }
    }),
  }
}

/** Есть ли в разделе запись, подходящая под условие: частый вид goal. */
export const some = <T,>(items: T[], match: (item: T) => boolean): boolean => items.some(match)
