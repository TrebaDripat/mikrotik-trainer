import { describe, expect, it } from 'vitest'
import { termById } from '@/shared/glossary'
import { COURSES } from '@/shared/lessons'
import type { TrackId } from '@/shared/tracks'
import { explainLine } from '@/shared/bench/explain'
import { COMMANDS, MANUALS } from '@/core/shell'
import type { Block, Lesson } from '../types'

const INTERACTIVE = ['demo', 'scenario', 'order', 'sort', 'pick', 'cards']

/** Уроки о людях и собеседовании обходятся без терминов. */
const NO_TERMS = ['talk', 'interview', 'devops-interview', 'postmortem', 'ai-helper']

/** Все строки урока вместе с местом, где они стоят: ошибка сразу показывает, что править. */
function strings(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]]
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, item]) => (['id', 'kind', 'to', 'windowId', 'tabId', 'version', 'where', 'run', 'open'].includes(key) ? [] : strings(item, `${path}.${key}`)))
}
/** Моноширинный «экран» и строки для поиска печатаются как есть, к ним правила русского набора не относятся. */
const isScreen = (path: string) => /\.lines\.\d+$/.test(path) && !/\.(left|right)\.lines/.test(path)

/** Правила для всех уроков направления. files - то, что нашлось на диске, по пути ./<id>.ts. */
export function testLessons(track: TrackId, files: Record<string, { lesson: Lesson }>) {
  const { lessons } = COURSES[track]
  const written = lessons.flatMap((place) => {
    const file = files[`./${place.id}.ts`]
    return file ? [[place.id, file.lesson] as const] : []
  })

  describe.each(written)('урок %s', (id, lesson) => {
    const texts = strings(lesson)
    const prose = texts.filter(([path]) => !isScreen(path))
    /** В DevOps внутри обратных кавычек стоит код: к нему правила русского набора не относятся. */
    const words = track === 'net' ? prose : prose.map(([path, text]): [string, string] => [path, text.replace(/`[^`]*`/g, '`…`')])
    const bad = (rule: RegExp, among = prose) => among.filter(([, text]) => rule.test(text)).map(([path, text]) => `${path}: ${text}`)

    it('лежит в своём файле и заполнен целиком', () => {
      expect(lesson.id).toBe(id)
      expect(prose.filter(([, text]) => text.trim() === '')).toEqual([])
      expect(lesson.what.length).toBeGreaterThanOrEqual(2)
      expect(lesson.why.length).toBeGreaterThanOrEqual(2)
      expect(lesson.how.length).toBeGreaterThanOrEqual(2)
      expect(lesson.mistakes.length).toBeGreaterThanOrEqual(2)
      expect(lesson.remember.length).toBeGreaterThanOrEqual(2)
      expect(lesson.remember.length).toBeLessThanOrEqual(5)
    })

    it('в нём есть что пощёлкать', () => {
      const blocks: Block[] = [...lesson.what, ...lesson.why, ...lesson.how]
      expect(blocks.some((block) => typeof block !== 'string' && INTERACTIVE.includes(block.kind))).toBe(true)
    })

    it('слова из словаря существуют', () => {
      const terms = texts.flatMap(([, text]) => [...text.matchAll(/\[\[([^\]|]+)/g)].map((match) => match[1]!))
      expect(terms.filter((term) => !termById(term))).toEqual([])
      if (!NO_TERMS.includes(id)) expect(new Set(terms).size).toBeGreaterThanOrEqual(1)
      expect(bad(/\*\*[^*]*\[\[[^*]*\*\*/), 'слово из словаря внутри ударения не откроется').toEqual([])
    })

    it('вопросы заданы правильно', () => {
      expect(lesson.quiz.length).toBeGreaterThanOrEqual(3)
      expect(lesson.quiz.length).toBeLessThanOrEqual(5)
      for (const { ask, options, right } of lesson.quiz) {
        expect(options.length, ask).toBeGreaterThanOrEqual(3)
        expect(options.length, ask).toBeLessThanOrEqual(4)
        expect(options[right], ask).toBeDefined()
        expect(new Set(options.map((option) => option.text)).size, ask).toBe(options.length)
      }
      expect(new Set(lesson.quiz.map((question) => question.ask)).size).toBe(lesson.quiz.length)
    })

    it('в DevOps у практических уроков есть команды, и учебный терминал знает те, что отданы ему', () => {
      if (track === 'net') return expect(lesson.commands).toBeUndefined()
      expect(lesson.winbox, 'WinBox живёт в сетях').toBeUndefined()
      for (const place of lesson.commands ?? []) {
        expect(place.run.length, place.task).toBeGreaterThan(0)
        if (place.where === 'file') expect(place.title, place.task).toBeTruthy()
        if (!place.open) continue
        expect(place.run, `${place.task}: в терминал уходит одна строка`).toHaveLength(1)
        const [name = ''] = place.run[0]!.replace(/^sudo /, '').split(' ')
        expect(name in COMMANDS, `${place.task}: терминал не знает ${name}`).toBe(true)
        expect(explainLine(place.run[0]!, MANUALS).length, place.task).toBeGreaterThan(0)
      }
    })

    it('набран по правилам: тире, ёлочки, без восклицаний и консольных команд', () => {
      expect(bad(/ - /, words), 'дефис вместо тире').toEqual([])
      expect(bad(/"/, words), 'прямые кавычки').toEqual([])
      expect(bad(/!(?!\()/, words).filter((line) => !line.includes('`!')), 'восклицательный знак').toEqual([])
      expect(bad(/ {2,}/, words), 'двойной пробел').toEqual([])
      expect(bad(/\p{Extended_Pictographic}/u), 'эмодзи').toEqual([])
      expect(bad(/(^|[\s`])\/(ip|interface|system|tool|queue|user|export|ppp)\b/, texts), 'консоль RouterOS').toEqual([])
      expect(texts.filter(([, text]) => (text.split('`').length - 1) % 2 === 1), 'непарная обратная кавычка').toEqual([])
      expect(texts.filter(([, text]) => (text.split('**').length - 1) % 2 === 1), 'непарные звёздочки').toEqual([])
    })
  })

  it('написаны все уроки оглавления', () => {
    expect(lessons.map((lesson) => lesson.id).filter((id) => !files[`./${id}.ts`])).toEqual([])
  })
}
