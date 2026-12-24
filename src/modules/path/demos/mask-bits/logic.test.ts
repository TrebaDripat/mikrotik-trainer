import { describe, expect, it } from 'vitest'
import { parseIp } from '@/shared/net/ip'
import { addressesWord, bitsWord, borderText, bytesOf, factsOf } from './logic'

const ip = parseIp('192.168.88.50')!

describe('биты маски', () => {
  it('раскладывает адрес на четыре раза по восемь клеток', () => {
    expect(bytesOf(ip)).toEqual(['11000000', '10101000', '01011000', '00110010'])
  })
  it('/24 - обычная сеть офиса', () => {
    expect(factsOf(ip, 24)).toEqual({ mask: '255.255.255.0', network: '192.168.88.0', broadcast: '192.168.88.255', size: 256, usable: 254, role: 'host' })
  })
  it('/26 и /30 дают 62 и 2 места', () => {
    expect(factsOf(ip, 26)).toMatchObject({ mask: '255.255.255.192', network: '192.168.88.0', broadcast: '192.168.88.63', usable: 62 })
    expect(factsOf(ip, 30)).toMatchObject({ network: '192.168.88.48', broadcast: '192.168.88.51', usable: 2 })
  })
  it('замечает служебные адреса', () => {
    expect(factsOf(parseIp('192.168.88.0')!, 24).role).toBe('network')
    expect(factsOf(parseIp('192.168.88.63')!, 26).role).toBe('broadcast')
  })
  it('склоняет биты и адреса', () => {
    expect([8, 22, 24].map(bitsWord)).toEqual(['бит', 'бита', 'бита'])
    expect([4, 64, 256].map(addressesWord)).toEqual(['адреса', 'адреса', 'адресов'])
  })
  it('говорит, где прошла черта', () => {
    expect(borderText(8)).toContain('после первого')
    expect(borderText(24)).toContain('после третьего')
    expect(borderText(26)).toContain('внутри четвёртого')
  })
})
