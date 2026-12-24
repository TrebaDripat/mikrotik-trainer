import { describe, expect, it } from 'vitest'
import { best, clamp, grade, level, ROOMS, wallsBetween } from './logic'

const [common, director, store] = ROOMS
const CORNER = { x: 1, y: 1 }

describe('сигнал и стены', () => {
  it('из угла общей комнаты до склада мешает бетон', () => {
    expect(wallsBetween(CORNER, store.at)).toEqual(['concrete'])
    expect(grade(level(CORNER, store.at))).toBe('bad')
    expect(grade(level(CORNER, director.at))).toBe('good')
  })
  it('вдвое дальше — минус 9 дБ, стена отнимает своё сверху', () => {
    expect(level({ x: 1, y: 1 }, { x: 3, y: 1 }) - level({ x: 1, y: 1 }, { x: 5, y: 1 })).toBe(9)
    expect(level({ x: 5, y: 1 }, { x: 7, y: 1 })).toBe(level({ x: 1, y: 1 }, { x: 3, y: 1 }) - 4)
  })
  it('есть место, откуда одной точки хватает всем', () => {
    const middle = { x: 7, y: 2.5 }
    expect(ROOMS.every((room) => level(middle, room.at) >= -67)).toBe(true)
  })
  it('с двумя точками берут ту, которую слышно лучше', () => {
    expect(best([CORNER, { x: 9, y: 5 }], store.at).index).toBe(1)
    expect(best([CORNER, { x: 9, y: 5 }], common.at).index).toBe(0)
  })
  it('точка не уходит за стены офиса', () => {
    expect(clamp({ x: -3, y: 99 })).toEqual({ x: 0.4, y: 6.6 })
  })
})
