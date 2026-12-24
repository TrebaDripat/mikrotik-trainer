import type { StateCreator } from 'zustand'
import type { RosVersion } from '@/core/router/types'
import { questKey, type QuestId, type QuestKey } from '@/shared/quests'
import type { AppState } from './index'

export interface ActiveQuest {
  id: QuestId
  version: RosVersion
  /** Шаги, где ученик нажал «Понятно»: их нельзя вывести из состояния роутера. */
  confirmed: string[]
}

export interface QuestSlice {
  activeQuest: ActiveQuest | null
  completed: Partial<Record<QuestKey, true>>
  /**
   * Последний завершённый квест. seq растёт при каждом завершении: мини-схема следит за ним
   * и сразу запускает проверочные пакеты, даже если квест пройден повторно.
   */
  lastCompleted: { id: QuestId; version: RosVersion; seq: number } | null
  /** Короткая реплика тренера, когда ученик торопится (например, нажал OK раньше времени). */
  nudge: { text: string; seq: number } | null
  beginQuest: (id: QuestId, version: RosVersion) => void
  confirmStep: (stepId: string) => void
  completeQuest: () => void
  leaveQuest: () => void
  setNudge: (text: string | null) => void
  resetProgress: () => void
}

export const createQuestSlice: StateCreator<AppState, [], [], QuestSlice> = (set) => ({
  activeQuest: null,
  completed: {},
  lastCompleted: null,
  nudge: null,
  beginQuest: (id, version) => set({ activeQuest: { id, version, confirmed: [] }, activeTicket: null, closedTicket: null, nudge: null }),
  confirmStep: (stepId) =>
    set((state) =>
      state.activeQuest && !state.activeQuest.confirmed.includes(stepId)
        ? { activeQuest: { ...state.activeQuest, confirmed: [...state.activeQuest.confirmed, stepId] }, nudge: null }
        : state,
    ),
  completeQuest: () =>
    set((state) => {
      if (!state.activeQuest) return state
      const { id, version } = state.activeQuest
      return {
        activeQuest: null,
        nudge: null,
        completed: { ...state.completed, [questKey(id, version)]: true },
        lastCompleted: { id, version, seq: (state.lastCompleted?.seq ?? 0) + 1 },
      }
    }),
  leaveQuest: () => set({ activeQuest: null, nudge: null }),
  setNudge: (text) => set((state) => ({ nudge: text === null ? null : { text, seq: (state.nudge?.seq ?? 0) + 1 } })),
  resetProgress: () => set({ activeQuest: null, completed: {}, lastCompleted: null, nudge: null }),
})
