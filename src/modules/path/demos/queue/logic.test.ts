import { describe, expect, it } from 'vitest'
import { BEARABLE, CALL, CALM, CHANNEL, climb, loadOf } from './logic'

describe('скачивание и звонок в одном канале', () => {
  it('без предела скачивание забирает весь канал, и звонок ждёт дольше терпимого', () => {
    const load = loadOf('free', 20)
    expect(load.download + CALL).toBeCloseTo(CHANNEL)
    expect(load.delay).toBeGreaterThan(BEARABLE)
  })
  it('с пределом ниже канала звонок не ждёт, а качающий получает ровно предел', () => {
    expect(loadOf('limited', 30)).toEqual({ download: 30, full: false, delay: CALM })
  })
  it('предел не меньше канала ничего не ограничивает', () => {
    expect(loadOf('limited', CHANNEL)).toEqual(loadOf('free', 0))
    expect(loadOf('limited', 60)).toEqual(loadOf('free', 0))
  })
  it('задержка растёт постепенно и доходит до цели', () => {
    const line = climb(CALM, 320)
    expect(line.length).toBeGreaterThan(5)
    expect(line).toEqual([...line].sort((a, b) => a - b))
    expect(line.at(-1)).toBe(320)
  })
})
