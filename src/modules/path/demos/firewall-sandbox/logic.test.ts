import { describe, expect, it } from 'vitest'
import { move, PROBES, run, START, trace, type Rule } from './logic'

const probe = (id: string) => PROBES.find((item) => item.id === id)!
const good = (rules: readonly Rule[]) => PROBES.filter((item) => run(rules, item).good).map((item) => item.id)
const order = (...ids: string[]) => ids.map((id) => START.find((rule) => rule.id === id)!)

describe('маленький firewall', () => {
  it('вначале три пакета из пяти идут не туда', () => {
    expect(good(START)).toEqual(['reply', 'stranger'])
  })
  it('верный порядок чинит всё, а дыру для гостей надо выключить или спустить под запрет', () => {
    const fixed = order('replies', 'office-input', 'drop-input', 'office-out', 'drop-forward')
    expect(good(fixed)).toHaveLength(5)
    expect(good([START[0]!, ...fixed])).not.toContain('guest')
    expect(good([...fixed, START[0]!])).toHaveLength(5)
  })
  it('что не поймали, то пропущено: без правил входят и чужие', () => {
    const empty = START.map((rule) => ({ ...rule, on: false }))
    expect(run(empty, probe('stranger'))).toEqual({ caught: null, action: 'accept', good: false })
  })
  it('правило другой цепочки пакет не трогает, а ниже сработавшего он не доходит', () => {
    expect(trace(START, probe('admin'))).toEqual(['chain', 'hit', 'unseen', 'chain', 'chain', 'chain'])
  })
  it('правило меняется местами с соседним', () => {
    expect(move(START, 2, -1).map((rule) => rule.id).slice(0, 3)).toEqual(['guest-all', 'office-input', 'drop-input'])
  })
})
