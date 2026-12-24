import { describe, expect, it } from 'vitest'
import { HOST_IDS, PLAN } from '@/shared/net/plan'
import { addItem, updateItem } from './edit'
import { createInitialConfig } from './initial'
import { stateAfter, stateBefore } from './presets'
import { buildRuntime, ifaceFlags, runtimeOf } from './runtime'
import type { RosVersion } from './types'

const versions: RosVersion[] = ['v6', 'v7']

describe('пустой роутер', () => {
  it('никому не раздаёт адреса', () => {
    const runtime = buildRuntime(createInitialConfig(), 'v6')
    expect(runtime.wan).toBeNull()
    expect(runtime.hosts.laptop).toMatchObject({ source: 'apipa', problem: 'no-address' })
    expect(runtime.hosts.laptop.address).toMatch(/^169[.]254[.]/)
    expect(runtime.hosts.phone).toMatchObject({ source: 'none', problem: 'no-access-point' })
  })
})

describe.each(versions)('после квестов в %s', (version) => {
  it('квест 1: роутер получает белый адрес и маршрут по умолчанию', () => {
    const runtime = buildRuntime(stateAfter('base', version), version)
    expect(runtime.wan).toMatchObject({ address: PLAN.wanAddress, gateway: PLAN.ispGateway })
    expect(runtime.routes[0]).toMatchObject({ dstAddress: '0.0.0.0/0', flags: version === 'v6' ? 'DAS' : 'DAd' })
    expect(runtime.routes.map((route) => route.flags)).toContain(version === 'v6' ? 'DAC' : 'DAc')
    expect(runtime.dnsServers).toEqual([PLAN.ispDns])
    expect(runtime.hosts.laptop.problem).toBe('no-dhcp-server')
  })

  it('квест 2: ноутбук берёт адрес с конца пула, камера — закреплённый', () => {
    const { hosts, leases } = buildRuntime(stateAfter('dhcp', version), version)
    expect(hosts.laptop).toMatchObject({ address: PLAN.laptopAddress, gateway: PLAN.lanGateway, source: 'dhcp', problem: null })
    expect(hosts.camera).toMatchObject({ address: PLAN.cameraAddress, source: 'static-lease' })
    expect(leases.map((lease) => [lease.hostName, lease.dynamic, lease.status])).toEqual([
      ['IPCAM', false, 'bound'],
      ['LAPTOP', true, 'bound'],
    ])
  })

  it('квест 5: телефон в той же сети, что и ноутбук', () => {
    const config = stateAfter('wifi', version)
    const runtime = buildRuntime(config, version)
    expect(runtime.hosts.phone).toMatchObject({ serviceIfaceId: 'bridge:1', problem: null, openWifi: false })
    const port = runtime.bridgePorts.find((item) => item.ifaceId === (version === 'v6' ? 'wlan1' : 'wifi1'))
    expect(port?.dynamic).toBe(version === 'v7')
  })

  it('квест 6: гость в своей сети, остальные остались в основной', () => {
    const config = stateAfter('vlan', version)
    const { hosts, bridgeVlans } = buildRuntime(config, version)
    expect(hosts.guest).toMatchObject({ vlan: 20, serviceIfaceId: 'vlan:1', gateway: PLAN.guestGateway, problem: null })
    expect(hosts.guest.address).toBe('192.168.20.254')
    for (const id of ['laptop', 'camera', 'phone'] as const) expect(hosts[id]).toMatchObject({ serviceIfaceId: 'bridge:1', problem: null })
    const vlan20 = bridgeVlans.filter((row) => row.vlanIds === '20')
    expect(vlan20.flatMap((row) => row.currentTagged)).toEqual(version === 'v6' ? ['bridge:1', 'ether5'] : ['bridge:1', 'ether5', 'vap:1'])
    expect(vlan20.flatMap((row) => row.currentUntagged)).toEqual(version === 'v6' ? ['vap:1'] : [])
    expect(bridgeVlans.some((row) => row.dynamic && row.vlanIds === '1' && row.currentUntagged.includes('ether2'))).toBe(true)
  })

  it('состояние перед квестом совпадает с состоянием после предыдущего', () => {
    expect(stateBefore('nat', version)).toEqual(stateAfter('dhcp', version))
    expect(stateBefore('vlan', version)).toEqual(stateAfter('wifi', version))
  })
})

describe('типовые ошибки с VLAN', () => {
  it('v6: пока VLAN Filtering выключен, гость попадает в основную сеть', () => {
    const config = updateItem(stateAfter('vlan', 'v6'), 'ifaces', 'bridge:1', { vlanFiltering: false })
    expect(buildRuntime(config, 'v6').hosts.guest).toMatchObject({ serviceIfaceId: 'bridge:1', gateway: PLAN.lanGateway })
  })

  it.each(versions)('%s: без моста в Tagged гость остаётся без адреса', (version) => {
    const config = updateItem(stateAfter('vlan', version), 'bridgeVlans', 'bridge-vlan:1', { tagged: ['ether5'] })
    expect(buildRuntime(config, version).hosts.guest).toMatchObject({ source: 'apipa', problem: 'bridge-not-tagged' })
  })

  it('порт с admit only VLAN tagged не пускает обычный компьютер', () => {
    const config = updateItem(stateAfter('vlan', 'v6'), 'bridgePorts', 'port:1', { frameTypes: 'admit only VLAN tagged' })
    expect(buildRuntime(config, 'v6').hosts.laptop.problem).toBe('frames-rejected')
  })

  it('v7: пароль без отмеченных типов шифрования закрывает сеть, без пароля она открыта', () => {
    const config = stateAfter('wifi', 'v7')
    const security = (patch: { authTypes: []; passphrase: string }) => buildRuntime(updateItem(config, 'wifiSecurities', 'wifi-sec:1', patch), 'v7').hosts.phone.openWifi
    expect(security({ authTypes: [], passphrase: PLAN.wifiPassword })).toBe(false)
    expect(security({ authTypes: [], passphrase: '' })).toBe(true)
  })

  it('чужой PVID уводит ноутбук в гостевую сеть', () => {
    const config = updateItem(stateAfter('vlan', 'v6'), 'bridgePorts', 'port:1', { pvid: 20 })
    expect(buildRuntime(config, 'v6').hosts.laptop).toMatchObject({ vlan: 20, gateway: PLAN.guestGateway })
  })
})

describe('метки в обратную сторону', () => {
  it('порт в Tagged для своего PVID: запрос доходит, а ответ устройство не поймёт', () => {
    const config = updateItem(stateAfter('vlan', 'v6'), 'bridgeVlans', 'bridge-vlan:1', { tagged: ['bridge:1', 'ether5', 'vap:1'], untagged: [] })
    const runtime = buildRuntime(config, 'v6')
    expect(runtime.hosts.guest).toMatchObject({ source: 'apipa', problem: 'replies-tagged' })
    const row = runtime.bridgeVlans.find((item) => item.id === 'bridge-vlan:1')
    expect(row?.currentTagged).toContain('vap:1')
    expect(row?.currentUntagged).not.toContain('vap:1')
  })

  it('мост, который принимает только кадры с меткой, отрезает домашние устройства от роутера', () => {
    const config = updateItem(stateAfter('vlan', 'v7'), 'ifaces', 'bridge:1', { frameTypes: 'admit only VLAN tagged' })
    const { hosts } = buildRuntime(config, 'v7')
    expect(hosts.laptop.problem).toBe('bridge-rejects')
    expect(hosts.guest.problem).toBeNull()
  })
})

describe('маршруты в одну сеть', () => {
  it.each([
    ['v6', 'DAS', 'S'],
    ['v7', 'DAd', 's'],
  ] as const)('%s: работает маршрут с меньшим Distance, запасной стоит без буквы A', (version, first, second) => {
    const config = addItem(stateAfter('base', version), 'routes', { id: 'route:1', dstAddress: '0.0.0.0/0', gateway: PLAN.ispGateway, distance: 5, checkGateway: '', disabled: false, comment: '' })
    const defaults = buildRuntime(config, version).routes.filter((route) => route.dstAddress === '0.0.0.0/0')
    expect(defaults.map((route) => [route.flags, route.active])).toEqual([
      [first, true],
      [second, false],
    ])
  })
})

describe('флаги и память', () => {
  it('показывает R, S и X как в списке Interfaces', () => {
    const config = stateAfter('base', 'v6')
    const runtime = runtimeOf(config, 'v6')
    const flags = Object.fromEntries(config.ifaces.map((iface) => [iface.id, ifaceFlags(config, runtime, iface)]))
    expect(flags).toMatchObject({ ether1: 'R', ether2: 'RS', ether4: 'S', wlan1: 'X', 'bridge:1': 'R' })
  })

  it('на одну конфигурацию считает один раз', () => {
    const config = createInitialConfig()
    expect(runtimeOf(config, 'v7')).toBe(runtimeOf(config, 'v7'))
    expect(HOST_IDS.every((id) => runtimeOf(config, 'v7').hosts[id].id === id)).toBe(true)
  })
})
