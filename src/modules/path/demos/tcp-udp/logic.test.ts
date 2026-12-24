import { describe, expect, it } from 'vitest'
import { holes, PIECES, resent, rounds, send } from './logic'

const SEEDS = Array.from({ length: 40 }, (_, index) => index + 1)

describe('одна дорога, два способа доставки', () => {
  it('без потерь оба доставляют всё с первого раза', () => {
    const sending = send(0, 7)
    expect([resent(sending), rounds(sending), holes(sending)]).toEqual([0, 1, 0])
  })
  it('то же зерно - та же картина', () => {
    expect(send(30, 5)).toEqual(send(30, 5))
  })
  it('TCP доставляет всё, а дыры UDP - это куски, которые TCP посылал повторно', () => {
    for (const seed of SEEDS) {
      const { tcp, udp } = send(40, seed)
      expect(tcp).toHaveLength(PIECES.length)
      expect(udp).toEqual(tcp.map((attempt) => attempt === 1))
    }
  })
  it('потерь больше - лучше не станет ни одному', () => {
    for (const seed of SEEDS) {
      expect(holes(send(50, seed))).toBeGreaterThanOrEqual(holes(send(20, seed)))
      expect(resent(send(50, seed))).toBeGreaterThanOrEqual(resent(send(20, seed)))
    }
  })
  it('потери близки к тому, что показывает ползунок', () => {
    const lost = SEEDS.reduce((sum, seed) => sum + holes(send(30, seed)), 0) / (SEEDS.length * PIECES.length)
    expect(lost).toBeGreaterThan(0.2)
    expect(lost).toBeLessThan(0.4)
  })
})
