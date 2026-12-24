import { describe, expect, it } from 'vitest'
import { explain, ping } from './logic'

describe('ping между офисами', () => {
  it('с маршрутами на обоих роутерах доходит и возвращается', () => {
    expect(ping('first', { first: true, second: true })).toEqual({ there: { from: 0, to: 3, lost: false }, back: { from: 3, to: 0, lost: false } })
  })
  it('без обратного маршрута запрос дошёл, ответ пропал на втором роутере', () => {
    const result = ping('first', { first: true, second: false })
    expect(result.there.lost).toBe(false)
    expect(result.back).toEqual({ from: 3, to: 2, lost: true })
    expect(explain(result)).toContain('«Роутер 2»: он не знает дороги в 192.168.88.0/24')
  })
  it('те же маршруты, но ping из второго офиса: не выходит сам запрос', () => {
    const result = ping('second', { first: true, second: false })
    expect(result).toEqual({ there: { from: 3, to: 2, lost: true }, back: null })
  })
  it('без маршрутов запрос пропадает на своём же роутере', () => {
    expect(ping('first', { first: false, second: false }).there).toEqual({ from: 0, to: 1, lost: true })
  })
})
