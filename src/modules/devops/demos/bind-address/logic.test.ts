import { describe, expect, it } from 'vitest'
import { runLine, shopServer, visit } from '@/core/shell'
import { plain } from '@/shared/bench/ansi'
import { reach, RULE, SOCKET, verdict, VISITORS, type Bind, type Wall } from './logic'

const BINDS: Bind[] = ['none', 'local', 'all']
const WALLS: Wall[] = ['everyone', 'neighbors', 'nobody']
const all = (bind: Bind, wall: Wall) => VISITORS.map(({ id }) => reach(id, bind, wall))

describe('кто достучится до порта', () => {
  it('127.0.0.1 слышит только сам сервер, 0.0.0.0 - всех', () => {
    expect(all('local', 'everyone')).toEqual(['refused', 'refused', 'ok'])
    expect(all('all', 'everyone')).toEqual(['ok', 'ok', 'ok'])
  })

  it('экран молчит, пустое окошко отказывает', () => {
    expect(all('all', 'nobody')).toEqual(['timeout', 'timeout', 'ok'])
    expect(all('none', 'everyone')).toEqual(['refused', 'refused', 'refused'])
    expect(all('all', 'neighbors')).toEqual(['timeout', 'ok', 'ok'])
  })

  it('сам сервер экрана не замечает', () => {
    for (const bind of BINDS) expect(new Set(WALLS.map((wall) => reach('self', bind, wall))).size, bind).toBe(1)
  })

  it('учебный сервер ведёт себя так же', () => {
    const m = shopServer()
    const open = { ...m, firewall: { on: true, allow: [22, 80, 443, 8080] } }
    const ask = (from: 'outside' | 'inside', server = m) => visit(server, { scheme: 'http', host: '10.0.0.11', port: 8080, path: '/api/products', from })
    expect(ask('outside').failure).toBe('timeout')
    expect(ask('outside', open).failure).toBe('refused')
    expect(ask('inside').status).toBe(200)
    const row = plain(runLine(m, 'sudo ss -tlnp | grep 8080').out).trim().replace(/ +/g, ' ')
    expect(row).toBe(SOCKET.local)
  })

  it('для каждого положения есть своё объяснение, пустой ответ бывает только у закрытого', () => {
    expect(new Set(BINDS.flatMap((bind) => WALLS.map((wall) => verdict(bind, wall)))).size).toBe(9)
    expect(BINDS.filter((bind) => SOCKET[bind] === null)).toEqual(['none'])
    expect(WALLS.filter((wall) => RULE[wall] === null)).toEqual(['nobody'])
  })
})
