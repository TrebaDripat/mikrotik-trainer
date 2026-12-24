import type { ComponentType, ReactNode } from 'react'
import type { LevelId } from '@/shared/lessons'
import type { AppState } from '@/store'
import type { Practice } from '../types'

/** Чем первая страница одного направления отличается от другой: слова, ссылки и что делают руками. */
export interface PathView {
  title: string
  intro: string
  /** Чем занимаются в каждом разделе направления. Порядок тот же, в каком их проходят. */
  ways: { href: string; name: string; text: string }[]
  /** Квесты, заявки и задания, которые продолжают ступень. */
  works: (level: LevelId) => LevelWork[]
  /** Большая картинка между вступлением и ступенями. */
  Hero?: ComponentType
  art: Record<string, ReactNode>
}

export interface LevelWork {
  key: string
  title: string
  /** Уже сломано и надо починить; иначе учимся по шагам. */
  fix: boolean
  practice: Practice
  done: (state: AppState) => boolean
}
