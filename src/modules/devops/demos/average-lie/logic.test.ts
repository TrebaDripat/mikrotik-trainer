import { describe, expect, it } from 'vitest'
import { percentile, perMinute, repliesOf, SLOW_STEPS, statsOf, told, WAITS } from './logic'

describe('среднее и перцентили', () => {
  it('двое из ста ждут четыре секунды: среднее 200 мс, а p99 это видит', () => {
    const now = statsOf(2, 4000)
    expect(now.average).toBe(200)
    expect(now.p99).toBe(4000)
    expect(now.p95).toBeLessThan(200)
    expect(Math.abs(now.p50 - statsOf(0, 4000).p50)).toBeLessThan(5)
  })

  it('каждый перцентиль замечает беду со своего места', () => {
    expect(statsOf(1, 4000).p99).toBeLessThan(200)
    expect(statsOf(5, 4000).p95).toBeLessThan(200)
    expect(statsOf(6, 4000).p95).toBe(4000)
  })

  it('пример из урока: девяносто по 80 мс и десять по 4 с', () => {
    const times = [...Array<number>(90).fill(80), ...Array<number>(10).fill(4000)]
    expect([50, 90, 95].map((p) => percentile(times, p))).toEqual([80, 80, 4000])
    expect(times.reduce((sum, time) => sum + time) / 100).toBe(472)
  })

  it('когда среднее «выросло», столько всё равно не ждал никто', () => {
    for (const wait of WAITS)
      for (const slow of SLOW_STEPS.filter((count) => told(count, wait).includes('столько не ждал никто'))) {
        const { average } = statsOf(slow, wait)
        expect(repliesOf(slow, wait).every(({ time }) => time < average * 0.8 || time > average * 1.5), `${slow} по ${wait} мс`).toBe(true)
      }
  })

  it('в строю по росту каждое место занято один раз', () => {
    const row = repliesOf(7, 4000).toSorted((a, b) => a.place - b.place)
    expect(row.map(({ place }) => place)).toEqual(row.map((_, index) => index))
    expect(row.map(({ time }) => time)).toEqual(row.map(({ time }) => time).toSorted((a, b) => a - b))
  })

  it('два из ста при сорока запросах в секунду - это 48 раз в минуту', () => {
    expect(perMinute(2)).toBe(48)
  })
})
