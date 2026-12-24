import { clickTarget, confirmStep, currentSnapshot, dragRow, openRow, setField, startQuest } from './actions'
import { questDef } from './lookup'
import { questProgress } from './progress'
import { parseTarget, resolveTarget } from './targets'
import type { QuestStep, Snapshot, StepAction } from './types'
import type { RosVersion } from '@/core/router/types'
import type { QuestId } from '@/shared/quests'
import { useApp } from '@/store'

/** Одно движение мышкой: куда и что сделать. */
export interface Move {
  target: string
  action: StepAction
}

/** Ближайшее движение к выполнению шага. Если до цели ещё надо дойти, это щелчок по меню или вкладке. */
export function nextMove(step: QuestStep, s: Snapshot): Move {
  const target = typeof step.target === 'function' ? step.target(s) : step.target
  const here = resolveTarget(target, s)
  if (here !== target) return { target: here, action: { do: 'click' } }
  return { target, action: typeof step.action === 'function' ? step.action(s) : step.action }
}

/** Сделать это движение за ученика: кнопка «Показать» и тесты. */
export function runMove(move: Move, step: QuestStep) {
  const { target, action } = move
  if (action.do === 'click') return clickTarget(target)
  if (action.do === 'dblclick') return openRow(target)
  if (action.do === 'type' || action.do === 'select') return setField(target, action.value)
  if (action.do === 'multi') return setField(target, action.values)
  if (action.do === 'drag') return dragRow(target, action.before)
  if (action.do === 'look') return confirmStep(step.id)
  if (action.option === undefined) return setField(target, action.value)
  const { option, value } = action
  const t = parseTarget(target)
  const draft = 'defId' in t ? currentSnapshot().windows.find((w) => w.key === `${t.type}:${t.defId}`)?.draft : undefined
  const now = 'id' in t ? ((draft?.[t.id] as string[] | undefined) ?? []) : []
  setField(target, value ? [...now, option] : now.filter((item) => item !== option))
}

/**
 * Пройти квест от начала до конца без интерфейса. Возвращает заголовки шагов в порядке прохождения.
 * Бросает ошибку с названием шага, на котором квест застрял.
 */
export function playQuest(id: QuestId, version: RosVersion, limit = 400): string[] {
  startQuest(id, version)
  const quest = questDef(id, version)
  const log: string[] = []
  for (let i = 0; i < limit; i++) {
    if (!useApp.getState().activeQuest) return log
    const s = currentSnapshot()
    const { step, stage } = questProgress(quest, s)
    const before = JSON.stringify([s.windows, s.openMenu, s.openAddMenu, [...s.confirmed], s.config])
    const move = nextMove(step, s)
    runMove(move, step)
    const { message, nudge } = useApp.getState()
    if (message) throw new Error(`${id}:${version}, этап «${stage.title}», шаг «${step.title}» (${move.target}): ${message.text}`)
    const after = currentSnapshot()
    if (useApp.getState().activeQuest && JSON.stringify([after.windows, after.openMenu, after.openAddMenu, [...after.confirmed], after.config]) === before) {
      throw new Error(`${id}:${version}, этап «${stage.title}», шаг «${step.title}» ничего не изменил: ${move.target} ${JSON.stringify(move.action)}${nudge ? ` (${nudge.text})` : ''}`)
    }
    if (log.at(-1) !== step.title) log.push(step.title)
  }
  throw new Error(`${id}:${version}: квест не закончился за ${limit} движений`)
}
