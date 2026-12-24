import { describe, expect, it } from 'vitest'
import { checksInRow, EVERYONE, hide, isUseful, LINKS, middle, narrow } from './logic'

describe('поиск пополам', () => {
  it('где бы ни была поломка, пополам она находится за три проверки', () => {
    for (let broken = 0; broken < LINKS.length; broken++) {
      let suspects = EVERYONE
      let checks = 0
      while (suspects.from < suspects.to) {
        suspects = narrow(suspects, middle(suspects), broken)
        checks++
      }
      expect(suspects.from).toBe(broken)
      expect(checks).toBe(3)
    }
  })
  it('роутер отвечает, значит всё до него цело', () => {
    expect(narrow(EVERYONE, 3, 6)).toEqual({ from: 4, to: 7 })
    expect(narrow(EVERYONE, 3, 1)).toEqual({ from: 0, to: 3 })
  })
  it('повтор известного ничего не даёт', () => {
    expect(isUseful({ from: 4, to: 7 }, 2)).toBe(false)
    expect(isUseful({ from: 4, to: 7 }, 7)).toBe(false)
    expect(isUseful({ from: 4, to: 7 }, 5)).toBe(true)
  })
  it('подряд до дальней поломки идти долго', () => {
    expect(checksInRow(0)).toBe(1)
    expect(checksInRow(7)).toBe(7)
  })
  it('поломка прячется в новое место и не выходит за цепочку', () => {
    for (let previous = 0; previous < LINKS.length; previous++)
      for (const random of [0, 0.3, 0.6, 0.999]) {
        const place = hide(previous, random)
        expect(place).not.toBe(previous)
        expect(LINKS[place]).toBeDefined()
      }
  })
})
