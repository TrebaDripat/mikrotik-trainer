import { describe, expect, it } from 'vitest'
import { FRESH, hack, isTaken, put, room, rowsOf, told, TOTAL, usedBy } from './logic'

describe('машины и контейнеры на одном сервере', () => {
  it('контейнеров влезает в десять раз больше, и память при этом не переполнена', () => {
    expect([room('vm'), room('container')]).toEqual([7, 70])
    expect(usedBy('vm', room('vm'))).toBe(TOTAL)
    expect(usedBy('container', room('container'))).toBe(TOTAL)
  })

  it('одинаковое число программ занимает разную память: лишнее съели системы', () => {
    expect(usedBy('vm', 3)).toBe(2000)
    expect(usedBy('container', 3)).toBe(650)
  })

  it('строки картинки сходятся с числом программ', () => {
    expect(rowsOf('vm', 3)).toEqual([1, 1, 1, 0, 0, 0, 0])
    expect(rowsOf('container', 23)).toEqual([10, 10, 3, 0, 0, 0, 0])
  })

  it('сверх предела программа не ставится, и об этом сказано', () => {
    const full = put(FRESH, 'vm', true)
    expect(put(full, 'vm').count.vm).toBe(7)
    expect(told(full)).toContain('Больше не влезет')
    expect(told(put(full, 'container', true))).toContain('7 программ против 70')
  })

  it('дыра в ядре отдаёт одну машину или весь сервер с контейнерами', () => {
    expect([isTaken('vm', 0), isTaken('vm', 1), isTaken('container', 1)]).toEqual([true, false, true])
    expect(told(hack(FRESH))).toContain('ядро общее')
    expect(put(hack(FRESH), 'vm').hacked).toBe(false)
  })
})
