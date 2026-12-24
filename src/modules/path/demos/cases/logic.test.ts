import { describe, expect, it } from 'vitest'
import { CASES } from './data'
import { FRESH, isSolved, open, solvedCount } from './logic'

describe('дела', () => {
  it('в каждом хватает проверок и причин, а верная причина существует', () => {
    expect(CASES).toHaveLength(6)
    for (const file of CASES) {
      expect(file.checks.length, file.id).toBeGreaterThanOrEqual(5)
      expect(file.checks.length, file.id).toBeLessThanOrEqual(6)
      expect(file.causes, file.id).toHaveLength(4)
      expect(file.causes[file.right], file.id).toBeDefined()
    }
  })
  it('верная причина не стоит всегда на одном месте', () => {
    expect(new Set(CASES.map((file) => file.right)).size).toBeGreaterThanOrEqual(3)
  })
  it('проверка записывается один раз и в том порядке, в каком её открыли', () => {
    expect(open(open(open(FRESH, 3), 1), 3).opened).toEqual([3, 1])
  })
  it('дело закрывает только верная причина', () => {
    const [first] = CASES
    const wrong = { opened: [], cause: (first!.right + 1) % 4 }
    const right = { opened: [], cause: first!.right }
    expect(isSolved(first!, undefined)).toBe(false)
    expect(isSolved(first!, wrong)).toBe(false)
    expect(solvedCount({ [first!.id]: right })).toBe(1)
  })
})
