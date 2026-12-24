import { describe, expect, it } from 'vitest'
import { attempt, DOORS, doorState, FINE, type World } from './logic'

const last = (world: Partial<World>) => attempt({ ...FINE, ...world }).lines.at(-1)

describe('вход по SSH', () => {
  it('всё на местах - видно приглашение сервера', () => {
    expect(attempt(FINE)).toMatchObject({ stopped: null, repair: null })
    expect(last({})).toBe('deploy@shop-1:~$')
  })

  it('у каждой беды свои слова', () => {
    expect(last({ firewall: 'closed' })).toBe('ssh: connect to host 10.0.0.11 port 22: Connection timed out')
    expect(last({ service: 'down' })).toBe('ssh: connect to host 10.0.0.11 port 22: Connection refused')
    expect(last({ host: 'changed' })).toBe('Host key verification failed.')
    expect(last({ placed: false })).toBe('deploy@10.0.0.11: Permission denied (publickey).')
    expect(attempt({ ...FINE, mode: '644' }).lines).toContain('This private key will be ignored.')
  })

  it('бед несколько - отвечает первая дверь', () => {
    const all: World = { firewall: 'closed', service: 'up', host: 'changed', mode: '644', placed: false }
    expect(attempt(all).stopped).toBe('port')
    expect(attempt({ ...all, firewall: 'open' }).stopped).toBe('host')
    expect(attempt({ ...all, firewall: 'open', host: 'known' }).stopped).toBe('key')
    // Экран выбрасывает пакеты раньше, чем они дойдут до службы.
    expect(attempt({ ...all, service: 'down' }).lines).toEqual(attempt(all).lines)
  })

  it('ремонт за ремонтом приводит на сервер', () => {
    let world: World = { firewall: 'closed', service: 'down', host: 'changed', mode: '644', placed: false }
    const doors: string[] = []
    for (let answer = attempt(world); answer.repair; answer = attempt(world)) {
      doors.push(answer.stopped!)
      world = answer.repair.world
    }
    expect(doors).toEqual(['port', 'port', 'host', 'host', 'key', 'server'])
    expect(world).toEqual(FINE)
  })

  it('до дверей за закрытой дело не дошло', () => {
    expect(DOORS.map(({ id }) => doorState(id, 'key'))).toEqual(['passed', 'passed', 'stopped', 'ahead'])
    expect(DOORS.map(({ id }) => doorState(id, null))).toEqual(['passed', 'passed', 'passed', 'passed'])
  })
})
