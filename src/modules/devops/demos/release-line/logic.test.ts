import { describe, expect, it } from 'vitest'
import { FOR_ROBOT, LONGEST, span, STEPS, told, trip } from './logic'

describe('дорога правки', () => {
  it('руками правка больше ждёт, чем едет, и это почти двое суток', () => {
    const { total, work } = trip([])
    expect(total).toBe(LONGEST)
    expect(work).toBeLessThan(total / 10)
    expect(total).toBeGreaterThan(40 * 60)
    expect(total).toBeLessThan(48 * 60)
  })

  it('каждый шаг, отданный роботу, сокращает дорогу и число ручных действий', () => {
    const hand = trip([])
    for (const id of FOR_ROBOT) {
      const next = trip([id])
      expect(next.total).toBeLessThan(hand.total)
      expect(next.acts).toBeLessThan(hand.acts)
    }
  })

  it('чаще всего ошибаются на выкатке, потом на репетиции', () => {
    expect(trip([]).risky).toBe('deploy')
    expect(trip(['deploy']).risky).toBe('stage')
    expect(trip(FOR_ROBOT).risky).toBeNull()
  })

  it('чтение правки остаётся человеку', () => {
    expect(FOR_ROBOT).not.toContain('review')
    const all = trip([...FOR_ROBOT, 'review'])
    expect(all.rows.filter((row) => !row.byRobot).map((row) => row.id)).toEqual(['review'])
    expect(all.total).toBeLessThan(3 * 60)
  })

  it('шаги идут встык, а время читается по-русски', () => {
    const { rows } = trip(['check'])
    for (const [index, row] of rows.slice(1).entries()) expect(row.start).toBe(rows[index]!.start + rows[index]!.way.wait + rows[index]!.way.work)
    expect([span(2730), span(150), span(4), span(61)]).toEqual(['1 день 21 час', '2 часа 30 минут', '4 минуты', '1 час 1 минута'])
    expect(told([])).toContain('ждала')
    expect(told(['check', 'build'])).toContain(STEPS[4]!.name)
  })
})
