import { describe, expect, it } from 'vitest'
import { TERMS } from '../glossary'
import { COURSES, isLessonId, lessonHref, lessonInfo } from '../lessons'
import { DEV_TERMS } from './glossary'
import { DEV_LEVELS } from './lessons'
import { workInfo, WORKS } from './works'

const repeated = (items: readonly string[]) => items.filter((item, index) => items.indexOf(item) !== index)

describe('оглавления двух направлений', () => {
  it('id уроков, ступеней, слов и заданий не повторяются', () => {
    expect(repeated([...COURSES.net.lessons, ...COURSES.devops.lessons].map((lesson) => lesson.id))).toEqual([])
    expect(repeated([...COURSES.net.levels, ...COURSES.devops.levels].map((level) => level.id))).toEqual([])
    expect(repeated([...TERMS, ...DEV_TERMS].map((term) => term.id))).toEqual([])
    expect(repeated(WORKS.map((work) => work.id))).toEqual([])
  })

  it('ссылка на урок ведёт в своё направление', () => {
    expect(lessonHref('mask')).toBe('#/path/mask')
    expect(lessonHref('git-why')).toBe('#/devops/git-why')
    expect(lessonInfo('git-why').track).toBe('devops')
  })
})

describe('словарь DevOps', () => {
  it('каждое слово ведёт в урок DevOps и набрано по правилам', () => {
    expect(DEV_TERMS.filter((term) => !isLessonId(term.lesson) || lessonInfo(term.lesson).track !== 'devops').map((term) => term.id)).toEqual([])
    expect(DEV_TERMS.filter((term) => / - |"|!(?!\/)| {2}/.test(term.text)).map((term) => term.id)).toEqual([])
    expect(repeated(DEV_TERMS.map((term) => term.word))).toEqual([])
  })
})

describe('задания', () => {
  it('у каждой ступени, где есть что делать руками, есть задания, и ступень существует', () => {
    const levels = new Set<string>(DEV_LEVELS.map((level) => level.id))
    expect(WORKS.filter((work) => !levels.has(work.level)).map((work) => work.id)).toEqual([])
    for (const level of ['server', 'web', 'scripts', 'git', 'containers', 'delivery', 'iac', 'kube', 'watch']) expect(WORKS.some((work) => work.level === level), level).toBe(true)
    expect(workInfo('bad-gateway').kind).toBe('fix')
  })
})
