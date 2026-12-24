import { describe, expect, it } from 'vitest'
import { addItem, updateItem } from '@/core/router/edit'
import { filterRule, stateAfter } from '@/core/router/presets'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { runProbe } from './evaluate'
import { flowsOf } from './flows'
import { arpTable, ping, scan, trace } from './tools'
import { worldOf } from './world'

const versions = ['v6', 'v7'] as const
const office = (version: RosVersion) => stateAfter('vlan', version)
const status = (config: RouterConfig, dst: string, n = 0) => ping(worldOf(config, 'v6'), dst, n).status
const states = (config: RouterConfig, version: RosVersion = 'v6') => Object.fromEntries(flowsOf(worldOf(config, version)).map((flow) => [flow.id, flow.state]))
const route = (gateway: string, dstAddress = '0.0.0.0/0') => ({ id: 'route:1', dstAddress, gateway, distance: 1, checkGateway: '' as const, disabled: false, comment: '' })

describe('Ping и Traceroute', () => {
  it.each(versions)('в целой сети %s отвечают все: роутер, устройства, провайдер, интернет', (version) => {
    const world = worldOf(office(version), version)
    const all = [PLAN.lanGateway, PLAN.cameraAddress, world.runtime.hosts.laptop.address!, world.runtime.hosts.guest.address!, PLAN.ispGateway, PLAN.publicDns, PLAN.siteAddress]
    expect(all.map((ip) => ping(world, ip).status)).toEqual(all.map(() => ''))
    expect(trace(world, PLAN.siteAddress).map((hop) => hop.host)).toEqual([PLAN.ispGateway, '198.51.100.1', '198.51.100.9', PLAN.siteAddress])
  })

  it('каждая поломка молчит по-своему', () => {
    const config = office('v6')
    const noClient = updateItem(config, 'dhcpClients', 'dhcp-client:1', { disabled: true })
    expect(status(noClient, PLAN.publicDns)).toBe('no route to host')
    expect(status(noClient, PLAN.lanGateway)).toBe('')
    expect(trace(worldOf(noClient, 'v6'), PLAN.publicDns)).toMatchObject([{ status: 'no route to host' }])
    // Свободный адрес в своей сети: сначала тишина, потом роутер сам говорит, что не достал.
    expect([0, 1, 2, 3].map((n) => status(config, '192.168.88.77', n))).toEqual(['timeout', 'timeout', 'timeout', 'host unreachable'])
    // Адрес, которого нет в интернете: видно, что до провайдера дошло.
    expect(trace(worldOf(config, 'v6'), '10.1.2.3').map((hop) => hop.host)).toEqual([PLAN.ispGateway, '', '', ''])
  })

  it('чужой маршрут по половинам интернета виден и в Ping, и в ARP', () => {
    const halves = addItem(office('v6'), 'routes', route('203.0.113.99', '0.0.0.0/1'))
    expect(status(halves, PLAN.publicDns)).toBe('timeout')
    expect(status(halves, PLAN.ispGateway)).toBe('')
    expect(runProbe('router-internet', halves, 'v6').ok).toBe(false)
    expect(arpTable(worldOf(halves, 'v6'))).toContainEqual({ ip: '203.0.113.99', mac: '', ifaceId: 'ether1' })
  })

  it('Firewall решает: запрет ответов в input глушит ping самого роутера', () => {
    const config = office('v6')
    const strict = { ...config, filter: [filterRule(config, { chain: 'input', action: 'drop' }), ...config.filter] }
    expect(status(strict, PLAN.publicDns)).toBe('timeout')
    expect(status(strict, PLAN.cameraAddress)).toBe('timeout')
  })
})

describe('IP Scan и ARP', () => {
  it('находят устройства только в своей сети', () => {
    const world = worldOf(office('v6'), 'v6')
    expect(scan(world, 'bridge:1').map((item) => item.hostId)).toEqual(['camera', 'phone', 'laptop'])
    expect(scan(world, 'vlan:1').map((item) => item.hostId)).toEqual(['guest'])
    expect(scan(world, 'bridge:1', '192.168.88.1-192.168.88.60').map((item) => item.hostId)).toEqual(['camera'])
    expect(scan(world, 'ether2')).toEqual([])
    expect(arpTable(world).every((entry) => entry.mac !== '')).toBe(true)
  })
})

describe('кто сейчас качает', () => {
  it.each(versions)('в целой сети %s качают все, у кого по проверкам есть интернет', (version) => {
    const config = office(version)
    expect(states(config, version)).toEqual({ 'laptop-443': 'works', 'laptop-3478': 'works', 'phone-443': 'works', 'guest-443': 'works', 'camera-80': 'works' })
    for (const id of ['laptop-internet', 'phone-internet', 'guest-internet', 'outside-camera'] as const) expect(runProbe(id, config, version).ok).toBe(true)
  })

  it('узкая маска у роутера: запросы офиса видны, ответов нет', () => {
    const tight = updateItem(office('v6'), 'addresses', 'address:1', { address: '192.168.88.1/32', network: '192.168.88.1' })
    expect(states(tight)).toMatchObject({ 'laptop-53': 'answer-lost', 'laptop-3478': 'answer-lost', 'phone-53': 'answer-lost', 'guest-443': 'works' })
    expect(flowsOf(worldOf(tight, 'v6')).find((flow) => flow.id === 'laptop-3478')).toMatchObject({ down: 0 })
  })

  it('маршрут на мёртвый шлюз соединение не прячет, а запрет Firewall прячет', () => {
    const config = addItem(office('v6'), 'routes', route('203.0.113.99', '128.0.0.0/1'))
    expect(flowsOf(worldOf(config, 'v6')).find((flow) => flow.id === 'laptop-443')).toMatchObject({ state: 'astray', sentFrom: PLAN.wanAddress })
    const closed = { ...config, filter: [filterRule(config, { chain: 'forward', action: 'drop' }), ...config.filter] }
    expect(states(closed)).toMatchObject({ 'laptop-443': 'stuck' })
  })

  it('без имён звонок живёт, а сайты нет', () => {
    const config = office('v6')
    expect(states({ ...config, dns: { ...config.dns, allowRemoteRequests: false } })).toMatchObject({ 'laptop-53': 'no-answer', 'laptop-3478': 'works', 'phone-53': 'no-answer' })
  })

  it('без masquerade наружу едет серый адрес', () => {
    const flows = flowsOf(worldOf({ ...office('v6'), nat: [] }, 'v6'))
    expect(flows.find((flow) => flow.id === 'laptop-3478')).toMatchObject({ state: 'no-answer', sentFrom: '192.168.88.254' })
    expect(flows.some((flow) => flow.host === 'camera')).toBe(false)
  })

  it('камера переехала: соединение снаружи есть, ответа нет', () => {
    const moved = updateItem(office('v6'), 'leases', 'lease:1', { disabled: true })
    expect(states(moved)).toMatchObject({ 'camera-80': 'no-answer' })
  })
})
