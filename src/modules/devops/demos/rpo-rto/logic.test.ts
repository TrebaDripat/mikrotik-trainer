import { describe, expect, it } from 'vitest'
import { BACK, clock, copiesOf, CRASHES, EVERY, outcomeOf, PROMISE, spanText, SPAN, told } from './logic'

const HALF_PAST_FIVE = 870

describe('копии и авария', () => {
  it('копия в три ночи, авария в 17:30: потеряны заказы за 14 ч 30 мин', () => {
    expect(clock(HALF_PAST_FIVE)).toBe('17:30')
    const now = outcomeOf('day', HALF_PAST_FIVE, 60)
    expect(spanText(now.lost)).toBe('14 ч 30 мин')
    expect(now.lostOrders).toBe(10_440)
  })

  it('чем чаще копии, тем меньше потеря, а время подъёма от них не зависит', () => {
    const all = EVERY.map(({ id }) => outcomeOf(id, HALF_PAST_FIVE, 240))
    expect(all.map(({ lost }) => lost)).toEqual([870, 150, 30, 1])
    expect(new Set(all.map(({ down }) => down)).size).toBe(1)
  })

  it('с редкими копиями обещание держится только по везению', () => {
    expect(outcomeOf('day', 30, 60).lucky).toBe(true)
    expect(outcomeOf('day', HALF_PAST_FIVE, 60).lucky).toBe(false)
    for (const crash of CRASHES) expect(outcomeOf('hour', crash, 60).lost, clock(crash)).toBeLessThanOrEqual(PROMISE.lose)
  })

  it('последняя копия всегда раньше аварии, а восстановление влезает в ленту', () => {
    for (const { id } of EVERY)
      for (const crash of CRASHES) {
        const { copy } = outcomeOf(id, crash, 60)
        expect(copy).toBeLessThan(crash)
        if (id !== 'stream') expect(copiesOf(id, crash).at(-1)).toBe(copy)
      }
    expect(CRASHES.at(-1)! + BACK.at(-1)!).toBeLessThanOrEqual(SPAN)
  })

  it('хвалит, только когда держатся оба обещания в любой час', () => {
    const good = EVERY.filter(({ id }) => CRASHES.every((crash) => told(outcomeOf(id, crash, 60)).startsWith('Оба обещания')))
    expect(good.map(({ id }) => id)).toEqual(['hour', 'stream'])
  })
})
