import { describe, expect, it } from 'vitest'
import { classify, EVENTS, remember, type Conn } from './logic'

describe('состояния соединений', () => {
  it('история проходит через все четыре состояния', () => {
    let table: Conn[] = []
    const states = EVENTS.map(({ packet }) => {
      const state = classify(table, packet)
      table = remember(table, packet)
      return state
    })
    expect(states).toEqual(['new', 'established', 'new', 'related', 'new', 'invalid'])
    // Чужой стук и обрывок строк не оставили.
    expect(table).toHaveLength(3)
    expect(table.map((conn) => conn.replied)).toEqual([true, false, false])
  })
  it('тот же ответ без строки в таблице уже не ответ', () => {
    expect(classify([], EVENTS[1]!.packet)).toBe('invalid')
  })
  it('без договорённости вторая сессия снаружи обычный новый гость', () => {
    const packet = { ...EVENTS[3]!.packet, expected: false }
    expect(classify([], packet)).toBe('new')
    expect(remember([], packet)).toEqual([])
  })
})
