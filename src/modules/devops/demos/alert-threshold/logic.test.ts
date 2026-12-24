import { describe, expect, it } from 'vitest'
import { HOLDS, listen, NIGHT, reportOf, runsOf, THRESHOLDS, told } from './logic'

const night = (threshold: number, hold: number) => reportOf(listen(threshold, hold).calls)

describe('порог и выдержка', () => {
  it('низкий порог без выдержки будит зря много раз за ночь', () => {
    const report = night(1, 0)
    expect(report.inVain).toBeGreaterThan(10)
    expect(report.late).toEqual([0, 0])
  })

  it('выдержка убирает всплески, но на столько же минут опаздывает', () => {
    expect(night(3, 0).inVain).toBe(4)
    expect(night(3, 5)).toEqual({ inVain: 0, late: [5, 5] })
    expect(night(3, 15)).toEqual({ inVain: 0, late: [15, 15] })
  })

  it('высокий порог не замечает беду, которая невысокая, но долгая', () => {
    expect(night(5, 5).late).toEqual([null, 5])
    expect(night(15, 0)).toEqual({ inVain: 0, late: [null, null] })
  })

  it('одна спокойная минута начинает отсчёт заново', () => {
    for (const threshold of THRESHOLDS)
      for (const hold of HOLDS)
        for (const minute of listen(threshold, hold).calls) expect(NIGHT.slice(minute - hold, minute + 1).every((value) => value > threshold), `${threshold} % и ${hold} мин`).toBe(true)
  })

  it('полоска состояний покрывает всю ночь без дыр', () => {
    expect(runsOf(listen(3, 5).states).reduce((sum, run) => sum + run.length, 0)).toBe(NIGHT.length)
  })

  it('хвалит только тот выбор, при котором не будят зря и ничего не пропускают', () => {
    const good = THRESHOLDS.flatMap((threshold) => HOLDS.filter((hold) => told(threshold, hold, night(threshold, hold)).startsWith('Так и ставят')).map((hold) => `${threshold} % и ${hold} мин`))
    expect(good).toEqual(['1 % и 5 мин', '2 % и 5 мин', '3 % и 5 мин'])
  })
})
