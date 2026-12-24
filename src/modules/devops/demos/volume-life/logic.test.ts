import { describe, expect, it } from 'vitest'
import { command, order, remove, restart, run, seen, START, told } from './logic'

describe('заказы и жизнь контейнера', () => {
  it('без тома заказы уходят вместе с контейнером, и новая база пуста', () => {
    const removed = remove(START)
    expect(seen(removed)).toBeNull()
    expect(removed.lost).toEqual([2049, 2050])
    expect(told(removed)).toContain('2 заказа')
    expect(seen(run(removed, false))).toEqual([])
  })

  it('с томом заказ переживает замену контейнера', () => {
    const working = order(run(remove(START), true))
    expect(working.box?.inside).toEqual([])
    const updated = run(remove(working), true)
    expect(updated.box?.number).toBe(3)
    expect(seen(updated)).toEqual([2051])
    expect(updated.lost).toEqual([2049, 2050])
  })

  it('перезапуск ничего не стирает', () => {
    expect(seen(restart(START))).toEqual(seen(START))
  })

  it('забыли назвать том при запуске: данные целы, но база их не видит', () => {
    const forgot = run(remove(order(run(remove(START), true))), false)
    expect(seen(forgot)).toEqual([])
    expect(forgot.volume).toEqual([2051])
    expect(told(forgot)).toContain('не назвали')
  })

  it('команды те же, что в жизни: том ставят на /var/lib/postgresql', () => {
    expect(command(START)).toBe('docker run -d --name db --env-file .env.db postgres:18')
    expect(command(run(remove(START), true))).toContain('-v db-data:/var/lib/postgresql postgres:18')
    expect(command(remove(START))).toBe('docker rm -f db')
    expect(command(order(START))).toBeNull()
  })
})
