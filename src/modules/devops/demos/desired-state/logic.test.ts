import { describe, expect, it } from 'vitest'
import { have, remove, settled, setWant, setWatching, START, step, told, type World } from './logic'

const settle = (world: World): World => (settled(world) ? world : settle(step(world)))

describe('хочу и есть', () => {
  it('вместо удалённой копии встаёт новая, с другим именем', () => {
    const after = settle(remove(START, '8xk2p'))
    expect(have(after)).toBe(3)
    expect(after.pods.map((pod) => pod.tail)).not.toContain('8xk2p')
    expect(told(after)).toContain(after.newest!)
  })

  it('лишнее убирает, недостающее ставит, ноль копий тоже умеет', () => {
    expect(have(settle(setWant(START, 5)))).toBe(5)
    expect(have(settle(setWant(START, 1)))).toBe(1)
    expect(have(settle(setWant(START, 0)))).toBe(0)
  })

  it('без controller-manager разница так и остаётся, а с ним исчезает', () => {
    const alone = settle(remove(setWatching(START, false), 'q7m5z'))
    expect(have(alone)).toBe(2)
    expect(told(alone)).toContain('некому')
    expect(have(settle(setWatching(alone, true)))).toBe(3)
  })

  it('имена живых копий не повторяются, сколько ни удаляй', () => {
    let world = settle(setWant(START, 6))
    for (let round = 0; round < 40; round++) {
      world = settle(remove(world, world.pods[round % 6]!.tail))
      expect(new Set(world.pods.map((pod) => pod.tail)).size).toBe(6)
    }
  })
})
