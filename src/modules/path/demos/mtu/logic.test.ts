import { describe, expect, it } from 'vitest'
import { drive } from './logic'

const file = { kind: 'file', size: 1500, whole: true, mss: false, noteLost: true } as const

describe('узкое место туннеля', () => {
  it('маленький ping проходит, а полный пакет файла встаёт', () => {
    expect(drive({ ...file, kind: 'ping', size: 60 }).result).toBe('fits')
    expect(drive(file).result).toBe('stuck')
  })
  it('граница ровно на 1420', () => {
    expect(drive({ ...file, size: 1420 }).result).toBe('fits')
    expect(drive({ ...file, size: 1421 }).result).toBe('stuck')
  })
  it('без запрета дробить пакет едет двумя кусками, и у каждого свой заголовок', () => {
    expect(drive({ ...file, whole: false })).toEqual({ result: 'split', parts: [1420, 100] })
  })
  it('записка дошла: файл уменьшает пакеты сам, а большой ping всё равно не проходит', () => {
    expect(drive({ ...file, noteLost: false })).toEqual({ result: 'shrunk', parts: [1420] })
    expect(drive({ ...file, kind: 'ping', noteLost: false }).result).toBe('stuck')
  })
  it('MSS помогает файлу, но не большому ping', () => {
    expect(drive({ ...file, mss: true })).toEqual({ result: 'trimmed', parts: [1420] })
    expect(drive({ ...file, kind: 'ping', mss: true }).result).toBe('stuck')
  })
})
