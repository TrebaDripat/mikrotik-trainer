import { describe, expect, it } from 'vitest'
import { choose, explain } from './logic'

describe('выбор маршрута', () => {
  it('самая узкая строка выигрывает у широких', () => {
    const choice = choose('192.168.99.20', [])
    expect(choice.matched).toEqual(['isp', 'spare', 'branches', 'branch'])
    expect(choice.winner?.id).toBe('branch')
    expect(explain(choice)).toContain('/24 точнее, чем /16')
  })
  it('одинаковые сети делит Distance', () => {
    const choice = choose('198.51.100.20', [])
    expect(choice.winner?.id).toBe('isp')
    expect(choice.rival?.id).toBe('spare')
    expect(explain(choice)).toContain('Distance')
  })
  it('выключили победителя - берёт следующую по точности, а потом по Distance', () => {
    expect(choose('192.168.99.20', ['branch']).winner?.id).toBe('branches')
    expect(choose('198.51.100.20', ['isp']).winner?.id).toBe('spare')
  })
  it('у сети рядом Distance меньше, но выигрывает она точностью', () => {
    expect(choose('192.168.88.50', []).winner?.id).toBe('lan')
  })
  it('без подходящей строки пакет выбрасывают', () => {
    const choice = choose('198.51.100.20', ['isp', 'spare'])
    expect(choice.winner).toBeNull()
    expect(explain(choice)).toContain('выбросит')
  })
})
