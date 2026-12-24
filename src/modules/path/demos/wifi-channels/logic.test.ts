import { describe, expect, it } from 'vitest'
import { air24, air5, band24, cells5 } from './logic'

const left = (channel: number, width: 20 | 40 = 20) => air24(channel, width).left

describe('эфир 2,4 ГГц', () => {
  it('каналы 1, 6 и 11 не налезают друг на друга', () => {
    expect(band24(1, 20).high).toBeLessThanOrEqual(band24(6, 20).low)
    expect(band24(6, 20).high).toBeLessThanOrEqual(band24(11, 20).low)
  })
  it('лучший канал тот, где сосед самый тихий, а не самый пустой с виду номер', () => {
    const best = Array.from({ length: 13 }, (_, index) => index + 1).sort((a, b) => left(b) - left(a))[0]
    expect(best).toBe(11)
  })
  it('между двумя соседями хуже, чем в очереди с любым из них', () => {
    expect(left(3)).toBeLessThan(Math.min(left(1), left(6)))
    expect(air24(3, 20).hits.map((hit) => hit.how)).toEqual(['partly', 'partly'])
  })
  it('40 МГц на 2,4 всегда хуже, чем 20 на том же канале', () => {
    for (let channel = 1; channel <= 13; channel++) expect(left(channel, 40), String(channel)).toBeLessThan(left(channel))
  })
})

describe('эфир 5 ГГц', () => {
  it('широкая полоса занимает свою четвёрку клеток', () => {
    expect(cells5(44, 80)).toEqual([36, 40, 44, 48])
    expect(cells5(44, 40)).toEqual([44, 48])
  })
  it('свободное место есть даже для 80 МГц, но широкой полосе проще задеть соседа', () => {
    expect(air5(116, 80).left).toBe(100)
    expect(air5(60, 40).left).toBe(100)
    expect(air5(60, 80).left).toBe(75)
  })
})
