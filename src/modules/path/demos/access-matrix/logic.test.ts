import { describe, expect, it } from 'vitest'
import { firstPacket, rulesOf, USUAL } from './logic'

describe('матрица доступа', () => {
  it('без запретов роутер пускает гостя к камере', () => {
    expect(rulesOf([]).map((rule) => rule.kind)).toEqual(['replies', 'outside'])
    expect(firstPacket([], 'guest', 'camera')).toEqual({ passed: true, rule: null })
  })
  it('запреты одной сети собраны в одну строку и стоят после ответов', () => {
    const rules = rulesOf(['guest>camera', 'guest>office'])
    expect(rules[0]!.kind).toBe('replies')
    expect(rules[1]).toEqual({ does: 'drop', from: 'guest', to: ['office', 'camera'], kind: 'pair' })
    expect(firstPacket(['guest>camera', 'guest>office'], 'guest', 'camera')).toEqual({ passed: false, rule: 2 })
  })
  it('запрет действует в одну сторону', () => {
    expect(firstPacket(['camera>office'], 'office', 'camera').passed).toBe(true)
    expect(firstPacket(['camera>office'], 'camera', 'office').passed).toBe(false)
  })
  it('обычная раскладка: гостю остаётся интернет, офис видит камеры', () => {
    expect(firstPacket(USUAL, 'guest', 'internet').passed).toBe(true)
    expect(firstPacket(USUAL, 'guest', 'camera').passed).toBe(false)
    expect(firstPacket(USUAL, 'office', 'camera').passed).toBe(true)
    expect(firstPacket(USUAL, 'camera', 'internet').passed).toBe(false)
  })
})
