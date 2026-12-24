import { describe, expect, it } from 'vitest'
import { isCrossover, linkSpeed, T568A, T568B, testCable } from './logic'

const right = T568B.map((wire) => wire.id)

describe('кабель', () => {
  it('верный порядок: лампочки загораются по очереди', () => {
    expect(testCable(right)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })
  it('перепутанные жилы тестер показывает парой чужих номеров', () => {
    expect(testCable([right[1]!, right[0]!, ...right.slice(2)]).slice(0, 3)).toEqual([2, 1, 3])
  })
  it('узнаёт перекрёстный кабель', () => {
    expect(isCrossover(T568A)).toBe(true)
    expect(testCable(T568A)).toEqual([3, 6, 1, 4, 5, 2, 7, 8])
  })
  it('синяя и коричневая пары нужны только гигабиту', () => {
    expect(linkSpeed([])).toBe('gigabit')
    expect(linkSpeed([4])).toBe('hundred')
    expect(linkSpeed([4, 5, 7, 8])).toBe('hundred')
  })
  it('без оранжевой или зелёной пары связи нет', () => {
    expect(linkSpeed([1])).toBe('none')
    expect(linkSpeed([6, 8])).toBe('none')
  })
})
