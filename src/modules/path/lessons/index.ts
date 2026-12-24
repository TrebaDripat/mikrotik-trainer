import { COURSES, type LessonId } from '@/shared/lessons'
import type { TrackId } from '@/shared/tracks'
import type { Lesson } from '../types'

/** Каждый урок лежит в своём файле: сети в lessons/<id>.ts, DevOps в modules/devops/lessons/<id>.ts. Грузится, когда его открыли. */
const FILES = import.meta.glob<{ lesson: Lesson }>(['./*.ts', '../../devops/lessons/*.ts', '!./index.ts', '!./*.test*.ts', '!../../devops/lessons/*.test.ts'])
const cache = new Map<LessonId, Promise<Lesson | null>>()

/** Обещание одно на урок: React ждёт его через use, и каждый раз это должен быть тот же объект. null - урок ещё не написан. */
export function loadLesson(id: LessonId): Promise<Lesson | null> {
  const known = cache.get(id)
  if (known) return known
  const load = FILES[`./${id}.ts`] ?? FILES[`../../devops/lessons/${id}.ts`]
  const lesson = load ? load().then((file) => file.lesson) : Promise.resolve(null)
  cache.set(id, lesson)
  return lesson
}

const everything = new Map<TrackId, Promise<Lesson[]>>()

/** Все написанные уроки направления по порядку: для проверки знаний. */
export function loadAllLessons(track: TrackId = 'net'): Promise<Lesson[]> {
  const known = everything.get(track)
  if (known) return known
  const all = Promise.all(COURSES[track].lessons.map((lesson) => loadLesson(lesson.id))).then((lessons) => lessons.filter((lesson) => lesson !== null))
  everything.set(track, all)
  return all
}
