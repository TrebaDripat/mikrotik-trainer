import { describe, expect, it } from 'vitest'
import { openLinks, shout, step, type Air, type Cables } from './logic'

const SILENCE: Air = { copies: [], heard: 0 }
const run = (cables: Cables, steps: number) => {
  let air = shout(cables, SILENCE)
  for (let i = 0; i < steps; i++) air = step(cables, air)
  return air
}

describe('петля', () => {
  it('один кабель: каждый услышал крик один раз, и всё стихло', () => {
    expect(run({ main: true, spare: false, rstp: false }, 5)).toEqual({ copies: [], heard: 3 })
  })
  it('два кабеля без RSTP: копии не кончаются, счётчик растёт каждый шаг', () => {
    const cables = { main: true, spare: true, rstp: false }
    expect(run(cables, 5).copies).toHaveLength(2)
    expect(run(cables, 50).heard - run(cables, 49).heard).toBe(4)
  })
  it('RSTP держит запасной закрытым, крик доходит по одному разу', () => {
    const cables = { main: true, spare: true, rstp: true }
    expect(openLinks(cables)).toEqual(['main'])
    expect(run(cables, 5)).toEqual({ copies: [], heard: 3 })
  })
  it('основной оборвали: запасной открылся, до второго свитча крик дошёл', () => {
    const cables = { main: false, spare: true, rstp: true }
    expect(openLinks(cables)).toEqual(['spare'])
    expect(run(cables, 5).heard).toBe(3)
  })
  it('RSTP, включённый во время шторма, его гасит', () => {
    const cables = { main: true, spare: true, rstp: false }
    let air = run(cables, 10)
    for (let i = 0; i < 2; i++) air = step({ ...cables, rstp: true }, air)
    expect(air.copies).toEqual([])
  })
})
