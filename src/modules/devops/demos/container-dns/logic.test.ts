import { describe, expect, it } from 'vitest'
import { ask, BOXES, PLANS } from './logic'

describe('имена контейнеров', () => {
  it('в сети по умолчанию имён нет ни у кого', () => {
    for (const from of BOXES) for (const name of BOXES.filter((box) => box !== from)) expect(ask('default', from, name)).toMatchObject({ kind: 'nameless', line: null })
  })

  it('в своей сети сосед находится по имени, ответ в том же виде, что у getent', () => {
    expect(ask('own', 'api', 'db')).toMatchObject({ kind: 'found', command: 'docker exec api getent hosts db', line: '172.18.0.4      db' })
  })

  it('localhost в любой сети - сам контейнер', () => {
    for (const { id } of PLANS) expect(ask(id, 'api', 'localhost').kind).toBe('self')
  })

  it('две сети: api видит обоих, а витрина до базы не дотянется', () => {
    expect(ask('split', 'web', 'api').kind).toBe('found')
    expect(ask('split', 'api', 'db')).toMatchObject({ kind: 'found', line: '172.19.0.3      db' })
    expect([ask('split', 'web', 'db').kind, ask('split', 'db', 'web').kind]).toEqual(['apart', 'apart'])
  })

  it('адреса в пределах сети не повторяются', () => {
    const all = PLANS.flatMap(({ nets }) => nets.map(({ hosts }) => Object.values(hosts)))
    for (const ips of all) expect(new Set(ips).size).toBe(ips.length)
  })
})
