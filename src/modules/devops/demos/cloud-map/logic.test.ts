import { describe, expect, it } from 'vitest'
import { ownerOf, PARTS, told, workOf, type PartId } from './logic'

const ALL: PartId[] = PARTS.map(({ id }) => id)

describe('кто обслуживает магазин в облаке', () => {
  it('на голых машинах за облаком только здание и железо', () => {
    for (const id of ALL) {
      expect(ownerOf(id, 'building', false)).toBe('cloud')
      expect(ownerOf(id, 'system', false)).toBe('you')
    }
    expect(workOf([])).toEqual({ yours: 18, shared: 0 })
  })

  it('управляемая база забирает обновления и подъём, а копию проверяешь ты', () => {
    expect([ownerOf('db', 'program', true), ownerOf('db', 'repair', true)]).toEqual(['cloud', 'cloud'])
    expect(ownerOf('db', 'copies', true)).toBe('both')
    expect(workOf(['db'])).toEqual({ yours: 14, shared: 1 })
  })

  it('своя программа и доступы не уходят облаку никогда', () => {
    expect(ownerOf('app', 'program', true)).toBe('you')
    expect(ALL.map((id) => ownerOf(id, 'access', true))).toEqual(['you', 'you', 'you', 'you'])
    expect(workOf(ALL)).toEqual({ yours: 5, shared: 2 })
  })

  it('чем больше отдано, тем меньше остаётся, и обратно', () => {
    const left = ALL.map((_, count) => workOf(ALL.slice(0, count + 1)).yours)
    expect(left).toEqual([...left].sort((a, b) => b - a))
    expect(workOf([])).toEqual(workOf(ALL.slice(0, 0)))
  })

  it('фраза говорит о последнем переключении, а в конце подводит итог', () => {
    expect(told([], null)).toContain('голые машины')
    expect(told(['db'], 'db')).toContain('PostgreSQL')
    expect(told([], 'db')).toContain('голой машине')
    expect(told(ALL, 'queue')).toContain('Счёт')
  })
})
