import { describe, expect, it } from 'vitest'
import { addressKind, formatIp, inCidr, maskText, networkOf, parseCidr, parseIp, parseRanges, subnetOf } from './ip'

describe('адреса', () => {
  it('разбирает и собирает обратно', () => {
    expect(formatIp(parseIp('192.168.88.1')!)).toBe('192.168.88.1')
    expect(parseIp('192.168.88')).toBeNull()
    expect(parseIp('192.168.88.256')).toBeNull()
    expect(parseCidr('192.168.88.1/33')).toBeNull()
    expect(parseCidr('192.168.88.1')).toMatchObject({ prefix: 32 })
  })

  it.each([
    [24, '255.255.255.0', 254],
    [25, '255.255.255.128', 126],
    [26, '255.255.255.192', 62],
    [27, '255.255.255.224', 30],
    [28, '255.255.255.240', 14],
    [29, '255.255.255.248', 6],
    [30, '255.255.255.252', 2],
    [31, '255.255.255.254', 2],
    [32, '255.255.255.255', 1],
  ])('/%i -> %s, адресов для устройств %i', (prefix, mask, usable) => {
    expect(maskText(prefix)).toBe(mask)
    expect(subnetOf(parseIp('192.168.88.77')!, prefix).usable).toBe(usable)
  })

  it('находит границы сети', () => {
    const net = subnetOf(parseIp('192.168.88.200')!, 25)
    expect([net.network, net.first, net.last, net.broadcast].map(formatIp)).toEqual(['192.168.88.128', '192.168.88.129', '192.168.88.254', '192.168.88.255'])
    expect(networkOf('192.168.88.1/24')).toBe('192.168.88.0/24')
    expect(inCidr('192.168.88.50', '192.168.88.1/24')).toBe(true)
    expect(inCidr('192.168.20.50', '192.168.88.1/24')).toBe(false)
  })

  it('отличает серые адреса от белых', () => {
    expect(['192.168.88.1', '10.0.0.1', '172.20.1.1'].map(addressKind)).toEqual(['private', 'private', 'private'])
    expect(['203.0.113.10', '8.8.8.8', '172.32.0.1'].map(addressKind)).toEqual(['public', 'public', 'public'])
    expect(['0.0.0.0', '255.255.255.255', '169.254.1.1'].map(addressKind)).toEqual(['unspecified', 'broadcast', 'link-local'])
  })

  it('читает диапазоны пула', () => {
    expect(parseRanges('192.168.88.2-192.168.88.254')).toHaveLength(1)
    expect(parseRanges('192.168.88.9-192.168.88.2')).toBeNull()
  })
})
