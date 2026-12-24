import { describe, expect, it } from 'vitest'
import { outcome } from './logic'

const none = { checkGateway: false, checkFar: false }
const gateway = { checkGateway: true, checkFar: false }
const far = { checkGateway: false, checkFar: true }

describe('два провайдера', () => {
  it('пока всё цело, работает маршрут с меньшим Distance', () => {
    expect(outcome('none', { checkGateway: true, checkFar: true })).toEqual({ route: 1, lostAt: null })
  })
  it('оборванный кабель роутер замечает без всяких проверок', () => {
    expect(outcome('cable', none)).toEqual({ route: 2, lostAt: null })
  })
  it('замолчавший шлюз без Check Gateway остаётся главным, и пакеты пропадают', () => {
    expect(outcome('gateway', none)).toEqual({ route: 1, lostAt: 'gateway' })
    expect(outcome('gateway', gateway)).toEqual({ route: 2, lostAt: null })
  })
  it('шлюз отвечает, а интернета нет: Check Gateway не помогает, помогает проверка дальше', () => {
    expect(outcome('beyond', gateway)).toEqual({ route: 1, lostAt: 'beyond' })
    expect(outcome('beyond', far)).toEqual({ route: 2, lostAt: null })
  })
})
