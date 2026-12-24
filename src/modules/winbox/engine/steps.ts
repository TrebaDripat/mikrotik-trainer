import type { RosVersion } from '@/core/router/types'
import type { QuestId } from '@/shared/quests'
import type { Ctx, QuestDef, QuestStage, QuestStep, Snapshot } from './types'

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

/** Выбрать из списка. value - значение варианта (для интерфейсов это id). */
export const choose = (dialogId: string, key: string, value: string, texts: StepText): QuestStep => field('dialog', dialogId, key, value, texts, { do: 'select', value })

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
export type Goal = (ctx: Ctx) => boolean
