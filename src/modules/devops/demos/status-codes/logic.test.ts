import { describe, expect, it } from 'vitest'
import { shopServer, stopUnit, visit, type Machine } from '@/core/shell'
import { blame, CASES, stateOf, type Case } from './logic'

const find = (id: string): Case => CASES.find((item) => item.id === id)!

describe('коды ответа', () => {
  it('первая цифра говорит, на чьей стороне ошибка', () => {
    expect([200, 301, 404, 502].map((code) => blame(code).tone)).toEqual(['ok', 'ok', 'asks', 'bad'])
    for (const { code, broken, id } of CASES) {
      if (code === null) continue
      if (code < 400) expect(broken, id).toBeNull()
      else if (code < 500) expect(broken, id).toBe('buyer')
      else expect(['nginx', 'api', 'db'], id).toContain(broken)
    }
  })

  it('500 программа говорит о себе, 502 и 504 говорит nginx о ней', () => {
    expect([find('bug').speaker, find('bug').broken]).toEqual(['api', 'api'])
    for (const id of ['dead', 'slow']) expect([find(id).speaker, find(id).broken], id).toEqual(['nginx', 'api'])
  })

  it('выключенный сервер не отвечает никаким числом', () => {
    const off = find('off')
    expect([off.code, off.speaker]).toEqual([null, null])
    expect(stateOf('api', off)).toBe('unreached')
  })

  it('учебный сервер отвечает теми же числами', () => {
    const m = shopServer()
    const code = (server: Machine, path: string, scheme: 'http' | 'https' = 'https') => visit(server, { path, scheme })
    expect(code(m, '/api/products').status).toBe(find('ok').code)
    expect(code(m, '/', 'http').status).toBe(find('moved').code)
    expect(code(m, '/net-takoi').status).toBe(find('typo').code)
    const dead = code(stopUnit(m, 'shop-api').m, '/api/products')
    expect(dead.status).toBe(find('dead').code)
    expect(dead.body).toContain(`502 ${find('dead').phrase}`)
  })

  it('у каждой беды на сервере есть команда, с которой начать', () => {
    expect(CASES.filter(({ broken, look }) => broken !== null && !look)).toEqual([])
  })
})
