import { describe, expect, it } from 'vitest'
import { overlaps, placeTag, type Box, type Side } from './place'

const bounds = { w: 900, h: 560 }
const tag = { w: 190, h: 38 }
const orders: Side[][] = [
  ['right', 'below', 'above', 'left'],
  ['below', 'above', 'right', 'left'],
]

const boxAt = ({ x, y }: { x: number; y: number }): Box => ({ x, y, ...tag })
const inside = ({ x, y, w, h }: Box) => x >= 0 && y >= 0 && x + w <= bounds.w && y + h <= bounds.h

describe('место бирки', () => {
  it('цель открыта, а бирка внутри макета, где бы цель ни стояла', () => {
    // Кнопка, пункт меню, поле и строка во всю ширину окна.
    for (const size of [{ w: 24, h: 22 }, { w: 138, h: 20 }, { w: 200, h: 20 }, { w: 880, h: 40 }]) {
      for (let x = 0; x + size.w <= bounds.w; x += 37) {
        for (let y = 0; y + size.h <= bounds.h; y += 29) {
          for (const order of orders) {
            const target = { x, y, ...size }
            const placed = boxAt(placeTag(target, tag, bounds, order))
            expect(overlaps(placed, target), `${JSON.stringify(target)} ${order[0]}`).toBe(false)
            expect(inside(placed), `${JSON.stringify(target)} ${order[0]}`).toBe(true)
          }
        }
      }
    }
  })

  it('при перетаскивании не закрывает и строку, которую тащат', () => {
    const goal = { x: 150, y: 300, w: 700, h: 40 }
    const dragged = { x: 150, y: 340, w: 700, h: 20 }
    const placed = boxAt(placeTag(goal, tag, bounds, ['below', 'above'], [dragged]))
    expect(overlaps(placed, dragged)).toBe(false)
    expect(overlaps(placed, goal)).toBe(false)
  })

  it('стрелка смотрит на середину цели, даже когда бирку прижало к краю', () => {
    const target = { x: 0, y: 100, w: 40, h: 20 }
    const { side, x, arrow } = placeTag(target, tag, bounds, ['below'])
    expect(side).toBe('below')
    expect(x + arrow).toBe(20)
  })
})
