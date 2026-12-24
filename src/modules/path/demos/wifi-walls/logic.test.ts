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
  it('на стену точку не поставить, и стык трёх стен не лучшее место', () => {
    const joint = clamp({ x: 6, y: 3.5 })
    expect(joint).toEqual({ x: 6.2, y: 3.7 })
    expect(level(joint, common.at)).toBeLessThan(-67)
    for (let x = 0; x <= 12; x += 0.5) {
      for (let y = 0; y <= 7; y += 0.5) {
        expect(Math.min(...ROOMS.map((room) => level(clamp({ x, y }), room.at)))).toBeLessThan(-55)
      }
    }
  })
  it('луч ровно через стык стен всё равно упирается в стену', () => {
    expect(wallsBetween({ x: 4, y: 1.5 }, { x: 8, y: 5.5 })).not.toEqual([])
    expect(wallsBetween({ x: 8, y: 5.5 }, { x: 4, y: 1.5 })).not.toEqual([])
  })
})
