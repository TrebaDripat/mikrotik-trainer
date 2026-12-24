import type { QuestDef, QuestStage, QuestStep, Snapshot } from './types'

/** Заголовок шага прямо сейчас. */
export const stepTitle = (step: QuestStep, s: Snapshot): string => step.instead?.(s) ?? step.title

export interface QuestProgress {
  /** Все этапы пройдены. */
  finished: boolean
  stageIndex: number
  stage: QuestStage
  step: QuestStep
  /** Номер текущего шага внутри этапа. */
  stepIndex: number
  /** Подсказка, если запись создана с ошибкой. */
  mistake: string | null
}

/**
 * Где ученик сейчас. Положение не хранится, а каждый раз выводится из состояния роутера и открытых окон:
 * закрыл диалог на полпути - подсветка сама вернётся к кнопке «+».
 */
export function questProgress(quest: QuestDef, s: Snapshot): QuestProgress {
  const stageDone = (stage: QuestStage) => (stage.goal ? stage.goal(s) : stage.steps.every((step) => step.done(s, step.id)))
  const open = quest.stages.findIndex((stage) => !stageDone(stage))
  const finished = open < 0
  const stageIndex = finished ? quest.stages.length - 1 : open
  const stage = quest.stages[stageIndex]!
  const undone = stage.steps.findIndex((step) => !step.done(s, step.id))
  const stepIndex = undone < 0 ? stage.steps.length - 1 : undone
  return { finished, stageIndex, stage, step: stage.steps[stepIndex]!, stepIndex, mistake: finished ? null : (stage.mistake?.(s) ?? null) }
}
