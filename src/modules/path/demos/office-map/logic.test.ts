import { describe, expect, it } from 'vitest'
import { officeState, type NodeId } from './logic'

const offline = (removed: NodeId[]) => officeState(removed).filter((state) => !state.internet).map((state) => state.id)
const alone = (removed: NodeId[]) => officeState(removed).filter((state) => state.id !== 'guest' && state.neighbours.length === 0).map((state) => state.id)

describe('офис без одной коробки', () => {
  it('всё на месте: интернет у всех, гость соседей не видит', () => {
    expect(offline([])).toEqual([])
    expect(officeState([]).find((state) => state.id === 'guest')?.neighbours).toEqual([])
    expect(officeState([]).find((state) => state.id === 'laptop')?.neighbours).toEqual(['printer', 'camera', 'phone'])
  })
  it('без роутера интернета нет ни у кого, а соседи остались', () => {
    expect(offline(['router'])).toHaveLength(5)
    expect(alone(['router'])).toEqual([])
  })
  it('без свитча каждый провод сам по себе', () => {
    expect(offline(['switch'])).toHaveLength(5)
    expect(alone(['switch'])).toEqual(['laptop', 'printer', 'camera', 'phone'])
  })
  it('без точки доступа страдают только телефоны', () => {
    expect(offline(['ap'])).toEqual(['phone', 'guest'])
  })
  it('вынутый принтер никому не мешает и сам в списке не значится', () => {
    expect(offline(['printer'])).toEqual([])
    expect(officeState(['printer'])).toHaveLength(4)
  })
})
