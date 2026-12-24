import { describe, expect, it } from 'vitest'
import { coins, coinsWord, costOf, shareOf, THINGS, topOf, totalOf, verdict, type Stand, type ThingId } from './logic'

const things: ThingId[] = ['vm', 'disk', 'address', 'nat', 'balancer']
const stand = (more: Partial<Stand> = {}): Stand => ({ things, evening: 'stop', days: 30, ...more })
const thing = (id: ThingId) => THINGS.find((item) => item.id === id)!

describe('счёт за забытый стенд', () => {
  it('выключенная машина не спасает: остальное тикает', () => {
    expect(costOf(thing('vm'), stand())).toBeLessThan(1)
    expect(costOf(thing('disk'), stand())).toBeCloseTo(3, 0)
    expect(totalOf(stand())).toBeGreaterThan(totalOf(stand({ evening: 'forget' })) * 0.8)
  })

  it('снесли в тот же вечер - дни больше ничего не меняют', () => {
    expect(totalOf(stand({ evening: 'destroy', days: 1 }))).toBe(totalOf(stand({ evening: 'destroy', days: 60 })))
    expect(totalOf(stand({ evening: 'destroy' }))).toBeLessThan(totalOf(stand()) / 100)
  })

  it('больше всех берёт не машина, а то, о чём не помнят', () => {
    expect(topOf(stand({ evening: 'forget' }))?.id).toBe('nat')
    expect(topOf(stand({ things: [...things, 'cluster'] }))?.id).toBe('cluster')
    expect(topOf(stand({ things: [] }))).toBeNull()
    expect(verdict(stand())).toContain('Больше всех берёт NAT-шлюз.')
    expect(verdict(stand({ things: ['balancer'] }))).toContain('берёт балансировщик.')
  })

  it('о выключенной машине не говорят, что она тикает', () => {
    for (const few of [['vm'], ['vm', 'disk']] satisfies ThingId[][]) {
      expect(topOf(stand({ things: few, days: 1 }))?.id).toBe('vm')
      expect(verdict(stand({ things: few, days: 1 }))).toContain('счётчик встал')
      expect(verdict(stand({ things: few, days: 1 }))).not.toContain('тикает')
    }
  })

  it('шлюз и адрес стоят друг к другу так же, как на странице цен AWS: 0,045 и 0,005', () => {
    expect(thing('nat').perDay / thing('address').perDay).toBeCloseTo(0.045 / 0.005)
  })

  it('полоса растёт с днями и не вылезает за край', () => {
    const at = (days: number) => shareOf(thing('nat'), stand({ days }))
    expect(at(10)).toBeLessThan(at(40))
    expect(at(60)).toBe(1)
    expect(shareOf(thing('nat'), stand({ things: [] }))).toBe(0)
  })

  it('числа читаются: дробь только у маленьких', () => {
    expect([0, 0.0125, 0.42, 3, 213.6].map(coins)).toEqual(['0', '0,01', '0,4', '3', '214'])
    expect([0.42, 1.04, 5.02, 213.6].map(coinsWord)).toEqual(['монеты', 'монета', 'монет', 'монет'])
  })
})
