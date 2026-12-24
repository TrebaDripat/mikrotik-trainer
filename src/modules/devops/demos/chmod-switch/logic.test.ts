import { describe, expect, it } from 'vitest'
import { digits, flip, has, letters, PEOPLE, verdict } from './logic'

describe('права на файл', () => {
  it('буквы и цифры говорят одно и то же', () => {
    expect([letters(0o755), digits(0o755)]).toEqual(['rwxr-xr-x', '755'])
    expect([letters(0o640), digits(0o640)]).toEqual(['rw-r-----', '640'])
    expect(digits(0)).toBe('000')
  })

  it('галочка меняет одно право и снимается так же', () => {
    const mode = flip(0o644, 'owner', 'x')
    expect(mode).toBe(0o744)
    expect(flip(mode, 'owner', 'x')).toBe(0o644)
  })

  it('каждый получает права своей строки', () => {
    const can = (mode: number, right: 'r' | 'w' | 'x') => PEOPLE.map(({ who }) => has(mode, who, right))
    expect(can(0o640, 'r')).toEqual([true, true, false])
    expect(can(0o755, 'w')).toEqual([true, false, false])
  })

  it('о 777 предупреждает, об открытом для чужих тоже', () => {
    expect(verdict(0o777)).toContain('никогда')
    expect(verdict(0o666)).toContain('Чужие могут менять')
  })
})
