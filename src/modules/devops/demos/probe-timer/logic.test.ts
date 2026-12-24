import { describe, expect, it } from 'vitest'
import { simulate, START, told } from './logic'

describe('пробы и время запуска', () => {
  it('запуск дольше терпения: перезапуск по кругу, и до людей дело не доходит', () => {
    const runs = simulate(START)
    expect(runs.map((run) => run.killedAt)).toEqual([30, 60, 100])
    expect(runs.every((run) => run.upAt === null && run.openAt === null)).toBe(true)
    expect(told(START)).toContain('CrashLoopBackOff')
  })

  it('первый перезапуск сразу, потом пауза: 10 секунд, 20 секунд', () => {
    const runs = simulate({ ...START, period: 5, failures: 3 })
    expect(runs.map((run) => run.from)).toEqual([0, 15, 40, 75])
  })

  it('startup даёт время проснуться, а liveness при этом остаётся строгой', () => {
    const [run, ...more] = simulate({ ...START, startup: true })
    expect(more).toEqual([])
    expect(run).toMatchObject({ upAt: 40, openAt: 40, killedAt: null })
    expect(run!.liveness[0]!.at).toBeGreaterThan(40)
  })

  it('быстрая программа успевает, и людей пускают, когда она ответила', () => {
    const [run] = simulate({ ...START, boot: 20 })
    expect(run).toMatchObject({ upAt: 20, openAt: 20, killedAt: null })
    expect(run!.liveness.filter((answer) => !answer.ok)).toHaveLength(1)
  })

  it('без readiness людей пускают к спящей программе', () => {
    const setup = { ...START, boot: 20, readiness: false }
    const [run] = simulate(setup)
    expect(run!.openAt).toBeLessThan(run!.upAt!)
    expect(told(setup)).toContain('видят ошибки')
  })

  it('терпеливая liveness спасает запуск, но долго не видит зависания', () => {
    const setup = { ...START, period: 20, failures: 6 }
    expect(simulate(setup)[0]!.killedAt).toBeNull()
    expect(told(setup)).toContain('120 секунд')
  })
})
