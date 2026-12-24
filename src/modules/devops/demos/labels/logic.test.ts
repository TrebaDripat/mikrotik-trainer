import { describe, expect, it } from 'vitest'
import { matches, PODS, relabel, strays, told, type Pod, type Selector } from './logic'

const ANY: Selector = { app: 'api', version: null }
const names = (selector: Selector, pods: readonly Pod[] = PODS) => pods.filter((pod) => matches(selector, pod)).map((pod) => pod.name.slice(-5))

describe('метки и селектор', () => {
  it('запросы получают все, на ком висит нужная метка, и только они', () => {
    expect(names(ANY)).toEqual(['8xk2p', 'q7m5z', 'n4x8h'])
    expect(told(ANY, PODS)).toContain('и старые, и новая')
  })

  it('вторая строка селектора сужает круг: так переключают версии', () => {
    expect(names({ app: 'api', version: '1.5.0' })).toEqual(['n4x8h'])
    expect(told({ app: 'api', version: '1.5.0' }, PODS)).toContain('blue/green')
    expect(told({ app: 'api', version: '1.4.2' }, PODS)).toContain('запросов не получает')
  })

  it('опечатка в селекторе не даёт ошибки, она даёт пустой список', () => {
    expect(names({ app: 'apii', version: null })).toEqual([])
    expect(told({ app: 'apii', version: null }, PODS)).toContain('503')
  })

  it('метке верят на слово: web с чужой меткой портит каждый четвёртый запрос', () => {
    const pods = relabel(PODS, 'web-7f9c6d5b84-t2r6w', 'api')
    expect(names(ANY, pods)).toHaveLength(4)
    expect(told(ANY, pods)).toContain('каждый четвёртый')
    expect(told({ app: 'web', version: null }, PODS)).toContain('nginx ждёт на 80')
  })

  it('под с чужой меткой теряет хозяина', () => {
    expect(strays(PODS)).toEqual([])
    expect(strays(relabel(PODS, 'api-6d5f9c7b48-8xk2p', 'apii')).map((pod) => pod.name)).toEqual(['api-6d5f9c7b48-8xk2p'])
  })
})
