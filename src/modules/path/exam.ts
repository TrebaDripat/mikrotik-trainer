import type { LessonId } from '@/shared/lessons'
import { shuffled } from './shuffle'
import type { Lesson, Question } from './types'

export interface ExamQuestion {
  lesson: LessonId
  question: Question
}

export const EXAM_LENGTH = 20
/** С такой доли верных ответов проверка сдана. На MTCNA проходной балл 60 %, здесь строже: торопиться некуда. */
export const PASS_SHARE = 0.75

/** Случайные вопросы из написанных уроков: сначала по одному из разных уроков, поэтому темы не повторяются, пока их хватает. */
export function pickExam(lessons: Lesson[], seed: number, length = EXAM_LENGTH): ExamQuestion[] {
  const picked: ExamQuestion[] = []
  for (let round = 0; picked.length < length; round++) {
    const left = shuffled(lessons.length, seed + round).flatMap((at): ExamQuestion[] => {
      const lesson = lessons[at]!
      const order = shuffled(lesson.quiz.length, `${seed} ${lesson.id}`)
      const question = lesson.quiz[order[round] ?? -1]
      return question ? [{ lesson: lesson.id, question }] : []
    })
    if (left.length === 0) break
    picked.push(...left)
  }
  return picked.slice(0, length)
}
