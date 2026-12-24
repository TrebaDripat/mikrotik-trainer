import type { StateCreator } from 'zustand'
import type { LessonId } from '@/shared/lessons'
import type { AppState } from '@/store'

/** Где ученик на «Пути админа». Переживает закрытие браузера. */
export interface PathSlice {
  lessonsDone: Partial<Record<LessonId, true>>
  /** Последний открытый урок: сюда ведёт кнопка «Продолжить». */
  lastLesson: LessonId | null
  /** Лучший результат общей проверки, доля верных ответов от 0 до 1. */
  examBest: number | null
  /** Урок, из которого ушли заниматься делом: из остальных разделов на него ведёт ссылка в шапке. */
  returnTo: LessonId | null
  openLesson: (id: LessonId) => void
  passLesson: (id: LessonId) => void
  saveExam: (share: number) => void
}

export const createPathSlice: StateCreator<AppState, [], [], PathSlice> = (set) => ({
  lessonsDone: {},
  lastLesson: null,
  examBest: null,
  returnTo: null,
  openLesson: (lastLesson) => set({ lastLesson, returnTo: null }),
  passLesson: (id) => set((state) => (state.lessonsDone[id] ? state : { lessonsDone: { ...state.lessonsDone, [id]: true } })),
  saveExam: (share) => set((state) => ({ examBest: Math.max(share, state.examBest ?? 0) })),
})
