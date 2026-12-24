import { describe, expect, it } from 'vitest'
import { deliver } from './logic'

describe('память свитча', () => {
  it('незнакомого получателя ищет во всех портах и запоминает отправителя', () => {
    expect(deliver([], 'pc', 'printer')).toEqual({ memory: ['pc'], received: ['printer', 'camera', 'tv'], reason: 'flood', learned: true })
  })
  it('ответ уходит в один порт: отправителя уже запомнили', () => {
    expect(deliver(['pc'], 'printer', 'pc')).toEqual({ memory: ['pc', 'printer'], received: ['pc'], reason: 'known', learned: true })
  })
  it('«всем сразу» получают все, даже если свитч знает каждого', () => {
    expect(deliver(['pc', 'printer', 'camera', 'tv'], 'camera', 'all')).toMatchObject({ received: ['pc', 'printer', 'tv'], reason: 'broadcast', learned: false })
  })
})
