import { describe, expect, it } from 'vitest'
import { HOSTS } from '@/shared/net/plan'
import { moveBefore, removeItem, updateItem } from './edit'
import { routerLog } from './log'
import { stateAfter } from './presets'
import type { RouterConfig } from './types'

const day = new Date(2026, 11, 24)
const lines = (history: RouterConfig[], version: 'v6' | 'v7' = 'v6') => routerLog(history, version, day).map((entry) => entry.message)

describe('журнал роутера', () => {
  it('начинается с загрузки, портов, адресов и входа админа', () => {
    const log = lines([stateAfter('vlan', 'v6')])
    expect(log[0]).toBe('router rebooted')
    expect(log).toContain('ether2 link up (speed 1000M, full duplex)')
    expect(log).toContain('dhcp-client on ether1-wan got IP address 203.0.113.10')
    expect(log).toContain(`dhcp1 assigned 192.168.88.254 to ${HOSTS.laptop.mac}`)
    expect(log.at(-1)).toBe('user admin logged in from 192.168.88.254 via winbox')
    expect(lines([stateAfter('vlan', 'v7')], 'v7')).toContain(`dhcp1 assigned 192.168.88.254 for ${HOSTS.laptop.mac} LAPTOP`)
  })

  it('из выключенного порта админ не входит', () => {
    const log = lines([updateItem(stateAfter('vlan', 'v6'), 'ifaces', 'ether2', { disabled: true })])
    expect(log.at(-1)).toMatch(/^user admin logged in from 192\.168\.88\.\d+ via winbox$/)
    expect(log.join()).not.toContain(HOSTS.laptop.mac)
  })

  it('записывает правки и то, что случилось после них', () => {
    const first = stateAfter('vlan', 'v6')
    const second = moveBefore(first, 'filter', 'filter:5', 'filter:1')
    const third = removeItem(second, 'nat', 'nat:1')
    const last = updateItem(third, 'ifaces', 'ether2', { disabled: true })
    const start = lines([first]).length
    expect(lines([first, second, third, last]).slice(start)).toEqual(['filter rule moved by admin', 'nat rule removed by admin', 'device changed by admin', 'ether2 link down'])
  })

  it('пустой пул — красная строка, а время идёт только вперёд', () => {
    const config = updateItem(stateAfter('vlan', 'v6'), 'pools', 'pool:1', { ranges: '192.168.88.50' })
    const log = routerLog([config, removeItem(config, 'nat', 'nat:1')], 'v6', day)
    expect(log.filter((entry) => entry.bad).map((entry) => entry.message)).toContain('dhcp1 failed to give out IP address: pool <dhcp_pool0> is empty')
    expect(log.map((entry) => entry.time)).toEqual(log.map((entry) => entry.time).toSorted())
    // Админ без адреса входит по MAC.
    expect(log.find((entry) => entry.topics === 'system,info,account')?.message).toContain(HOSTS.laptop.mac)
  })
})
