import { LESSONS, type LessonId } from '@/shared/lessons'
import type { Lesson } from '../types'

/** Каждый урок лежит в своём файле lessons/<id>.ts и грузится, когда его открыли. */
const FILES = import.meta.glob<{ lesson: Lesson }>(['./*.ts', '!./index.ts', '!./*.test.ts'])
const cache = new Map<LessonId, Promise<Lesson | null>>()

/** Обещание одно на урок: React ждёт его через use, и каждый раз это должен быть тот же объект. null - урок ещё не написан. */
export function loadLesson(id: LessonId): Promise<Lesson | null> {
  const known = cache.get(id)
  if (known) return known
  const load = FILES[`./${id}.ts`]
  const lesson = load ? load().then((file) => file.lesson) : Promise.resolve(null)
  cache.set(id, lesson)
  return lesson
}

let everything: Promise<Lesson[]> | null = null

/** Все написанные уроки по порядку: для проверки знаний. */
export const loadAllLessons = (): Promise<Lesson[]> =>
  (everything ??= Promise.all(LESSONS.map((lesson) => loadLesson(lesson.id))).then((lessons) => lessons.filter((lesson) => lesson !== null)))
