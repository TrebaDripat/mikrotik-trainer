import { describe, expect, it } from 'vitest'
import { canaryReached, COPIES, LEAD, outcomeAt, simulate, zeroReached, type Build, type Phase, type Plan, type Way } from './logic'

const run = (plan: Plan) => {
  const frames = simulate(plan)
  return { frames, ...outcomeAt(frames, plan) }
}
const phases = (plan: Plan): Phase[] => simulate(plan).map((frame) => frame.phase)
const WAYS: Way[] = ['recreate', 'rolling', 'blue-green', 'canary']
const BUILDS: Build[] = ['good', 'crash', 'flaky']
const good = (way: Way, check = true): Plan => ({ way, build: 'good', check, ...(way === 'canary' && { allAt: 30 }) })

describe('хорошая версия', () => {
  it('остановить и заменить: пока новые просыпаются, ошибку видит каждый', () => {
    const { failed, extra, phase } = run(good('recreate'))
    expect([failed, extra, phase]).toEqual([30, 0, 'done'])
  })

  it('с проверкой здоровья остальные три способа проходят без единой ошибки и стоят лишних копий', () => {
    const paid = { rolling: 2, 'blue-green': 8, canary: 2 }
    for (const way of ['rolling', 'blue-green', 'canary'] as const) {
      const { failed, extra, phase } = run(good(way))
      expect([way, failed, extra, phase]).toEqual([way, 0, paid[way], 'done'])
      expect(zeroReached(good(way))).toBe(true)
    }
    expect(zeroReached(good('recreate'))).toBe(false)
  })

  it('без проверки ошибки есть и по частям, и на двух сценах', () => {
    const rolling = run(good('rolling', false))
    expect(rolling.failed).toBeGreaterThan(15)
    expect(run(good('blue-green', false)).failed).toBeGreaterThan(15)
    // Канарейка просыпается те же пять секунд, но достаётся за это время двоим.
    expect(run({ way: 'canary', build: 'good', check: false }).failed).toBe(2)
  })

  it('по частям рабочих копий никогда не меньше восьми', () => {
    for (const { copies } of simulate(good('rolling'))) expect(copies.filter((copy) => copy.open && copy.state === 'ready').length).toBeGreaterThanOrEqual(COPIES)
  })
})

describe('версия падает при запуске', () => {
  it('с проверкой до покупателей она не доходит, кроме способа, где старых уже нет', () => {
    for (const way of WAYS) {
      const { onNew, failed, phase } = run({ way, build: 'crash', check: true })
      expect([way, onNew, phase]).toEqual([way, 0, 'stuck'])
      expect(failed > 0).toBe(way === 'recreate')
    }
  })

  it('без проверки по частям гаснет весь магазин', () => {
    const { frames } = run({ way: 'rolling', build: 'crash', check: false })
    expect(frames.at(-1)!.visits.every((visit) => !visit.ok)).toBe(true)
  })
})

describe('версия ошибается у каждого третьего', () => {
  it('проверка здоровья её пропускает: копии живы', () => {
    const { phase, failed, frames } = run({ way: 'rolling', build: 'flaky', check: true })
    expect(phase).toBe('done')
    expect(failed).toBeGreaterThan(50)
    const tail = frames.slice(-12).flatMap((frame) => frame.visits)
    expect(tail.filter((visit) => !visit.ok).length / tail.length).toBeCloseTo(1 / 3, 1)
  })

  it('канарейка: каждый двадцатый на новой версии, после отката - никто', () => {
    const plan: Plan = { way: 'canary', build: 'flaky', check: true, backAt: 40 }
    const { onNew, total, failed, back, extra } = run(plan)
    expect(onNew).toBeGreaterThan(5)
    expect(onNew / total).toBeLessThanOrEqual(0.05)
    expect(failed).toBe(Math.floor(onNew / 3))
    expect([back, extra]).toEqual([1, 1])
    expect(canaryReached(plan)).toBe(true)
  })

  it('пустил всех и только потом откатил - цель не засчитана', () => {
    expect(canaryReached({ way: 'canary', build: 'flaky', check: true, allAt: 30, backAt: 55 })).toBe(false)
    expect(canaryReached({ way: 'canary', build: 'crash', check: true, backAt: 20 })).toBe(false)
    expect(canaryReached({ way: 'rolling', build: 'crash', check: true, backAt: 20 })).toBe(false)
  })
})

describe('откат', () => {
  const backOf = (way: Way, extra: Partial<Plan> = {}) => run({ way, build: 'flaky', check: true, backAt: 40, ...extra }).back!

  it('две сцены и канарейка возвращают за секунду, по частям и с остановкой дольше', () => {
    expect([backOf('blue-green'), backOf('canary')]).toEqual([1, 1])
    expect(backOf('recreate')).toBeGreaterThan(5)
    expect(backOf('rolling')).toBeGreaterThan(backOf('recreate'))
  })

  it('чем раньше нажали, тем короче дорога назад', () => {
    expect(backOf('rolling', { backAt: LEAD + 7 })).toBeLessThan(backOf('rolling', { backAt: LEAD + 17 }))
  })

  it('после отката остаётся ровно восемь старых рабочих копий, в любой комбинации и в любую секунду', () => {
    for (const way of WAYS)
      for (const build of BUILDS)
        for (const check of [true, false])
          for (const backAt of [LEAD + 1, 9, 16, 30, 70]) {
            const { frames, phase, back } = run({ way, build, check, backAt })
            const { copies, visits } = frames.at(-1)!
            expect([way, build, check, backAt, phase]).toEqual([way, build, check, backAt, 'returned'])
            expect(copies.filter((copy) => copy.open)).toHaveLength(COPIES)
            expect(copies.every((copy) => copy.version === 'old' && copy.state === 'ready')).toBe(true)
            expect(visits.every((visit) => visit.ok)).toBe(true)
            expect(back).toBeGreaterThan(0)
          }
  })
})

it('ход до кнопки не меняется от того, что её потом нажали', () => {
  const plan: Plan = { way: 'rolling', build: 'flaky', check: true }
  expect(simulate({ ...plan, backAt: 20 }).slice(0, 20)).toEqual(simulate(plan).slice(0, 20))
})

it('выкатка проходит свои шаги по порядку', () => {
  const steps = (plan: Plan) => phases(plan).filter((phase, at, all) => phase !== all[at - 1])
  expect(steps(good('canary'))).toEqual(['before', 'waking', 'watch', 'spread', 'done'])
  expect(steps({ way: 'blue-green', build: 'crash', check: true, backAt: 20 })).toEqual(['before', 'waking', 'stuck', 'returned'])
})
