import { describe, expect, it } from 'vitest'
import { add, busy, drop, message, NODES, promised, ROOM, START, told, waiting, type Kind, type Pod } from './logic'

const fill = (...kinds: Kind[]): Pod[] => kinds.reduce<Pod[]>((pods, kind) => add(pods, kind), [])

describe('кто влезет на узел', () => {
  it('под не режут пополам: в сумме места хватает, а отчёт ждёт', () => {
    expect(waiting(START).map((pod) => pod.kind)).toEqual(['report'])
    expect(NODES.reduce((free, node) => free + ROOM.cpu - promised(START, node).cpu, 0)).toBe(1000)
    expect(told(START)).toContain('не режут пополам')
    expect(message(START, 'report')).toBe('0/3 nodes are available: 1 node(s) had untolerated taint(s), 2 Insufficient cpu.')
  })

  it('смотрят на обещания: узел почти простаивает и всё равно не подходит', () => {
    expect(busy(START, 'shop-2')).toBeLessThan(10)
    expect(told(START)).toContain('по обещаниям')
  })

  it('место освободилось, и ждущий встал сам', () => {
    const after = drop(START, 1)
    expect(waiting(after)).toEqual([])
    expect(after.find((pod) => pod.kind === 'report')?.node).toBe('shop-2')
  })

  it('новый под идёт туда, где обещано меньше, и обещаний не больше, чем есть', () => {
    expect(fill('api', 'api').map((pod) => pod.node)).toEqual(['shop-2', 'shop-3'])
    const crowd = fill('report', 'worker', 'api', 'api', 'worker', 'api', 'report', 'api', 'api', 'worker')
    for (const node of NODES) {
      expect(promised(crowd, node).cpu).toBeLessThanOrEqual(ROOM.cpu)
      expect(promised(crowd, node).mem).toBeLessThanOrEqual(ROOM.mem)
    }
  })

  it('память кончается раньше процессора, и причина тогда другая', () => {
    const pods = fill('worker', 'worker', 'worker', 'worker', 'worker')
    expect(message(pods, 'worker')).toBe('0/3 nodes are available: 1 node(s) had untolerated taint(s), 2 Insufficient memory.')
    expect(told(pods)).toContain('памяти')
  })
})
