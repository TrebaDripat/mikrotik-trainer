import type { StateCreator } from 'zustand'
import { lessonInfo, type LessonId } from '@/shared/lessons'
import type { TrackId } from '@/shared/tracks'
import type { AppState } from '@/store'

/** Где ученик на своём пути, в каждом направлении отдельно. Переживает закрытие браузера. */
export interface PathSlice {
  lessonsDone: Partial<Record<LessonId, true>>
  /** Последний открытый урок направления. */
  lastLesson: Partial<Record<TrackId, LessonId>>
  /** Лучший результат общей проверки, доля верных ответов от 0 до 1. */
  examBest: Partial<Record<TrackId, number>>
  /** Урок, из которого ушли заниматься делом: из остальных разделов на него ведёт ссылка в шапке. */
  returnTo: LessonId | null
  openLesson: (id: LessonId) => void
  passLesson: (id: LessonId) => void
  saveExam: (track: TrackId, share: number) => void
}

export const createPathSlice: StateCreator<AppState, [], [], PathSlice> = (set) => ({
  lessonsDone: {},
  lastLesson: {},
  examBest: {},
  returnTo: null,
  openLesson: (id) => set((state) => ({ lastLesson: { ...state.lastLesson, [lessonInfo(id).track]: id }, returnTo: null })),
  passLesson: (id) => set((state) => (state.lessonsDone[id] ? state : { lessonsDone: { ...state.lessonsDone, [id]: true } })),
  saveExam: (track, share) => set((state) => ({ examBest: { ...state.examBest, [track]: Math.max(share, state.examBest[track] ?? 0) } })),
})
