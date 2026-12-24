import { describe, expect, it } from 'vitest'
import { addItem, moveBefore, removeItem, updateItem } from '@/core/router/edit'
import { createInitialConfig } from '@/core/router/initial'
import { filterRule, natRule, stateAfter, stateBefore, WAN_DROP_RULE } from '@/core/router/presets'
import type { BridgeIface, RosVersion, RouterConfig } from '@/core/router/types'
import type { QuestId } from '@/shared/quests'
import { askRouter, CHECK_IDS, type CheckId } from './router-checks'

const VERSIONS: RosVersion[] = ['v6', 'v7']
const passed = (config: RouterConfig, version: RosVersion) => CHECK_IDS.filter((id) => askRouter(id, config, version).ok)

describe.each(VERSIONS)('роутер тренажёра, %s', (version) => {
  it('после всех квестов каждый пункт в порядке', () => {
    expect(passed(stateAfter('vlan', version), version)).toEqual(CHECK_IDS)
  })

  it('на пустом роутере в порядке только кабель и пустой firewall', () => {
    expect(passed(createInitialConfig(), version)).toEqual(['wan-link', 'lan-to-wan'])
  })

  const turnsOn: Partial<Record<QuestId, CheckId[]>> = {
    base: ['router-online', 'wan-address', 'default-route', 'dns', 'white-address', 'laptop-port', 'port-in-bridge', 'lan-address', 'laptop-vlan'],
    dhcp: ['dhcp-network', 'camera-lease', 'lan-dhcp', 'pool', 'laptop-lease'],
    nat: ['masquerade'],
    forward: ['dst-nat', 'forward-filter'],
    wifi: ['main-wifi'],
    vlan: ['bridge-tagged', 'guest-vlan', 'vlan-address', 'vlan-dhcp'],
  }
  it.each(Object.entries(turnsOn) as [QuestId, CheckId[]][])('квест %s включает свои пункты', (quest, checks) => {
    const before = passed(stateBefore(quest, version), version)
    const after = passed(stateAfter(quest, version), version)
    expect(before.filter((id) => checks.includes(id))).toEqual([])
    expect(after.filter((id) => !before.includes(id))).toEqual(CHECK_IDS.filter((id) => checks.includes(id)))
  })
})

interface Break {
  name: string
  check: CheckId
  config: RouterConfig
  says: string
  version?: RosVersion
}

const v6 = stateAfter('vlan', 'v6')
const v7 = stateAfter('vlan', 'v7')
const bridge = (patch: Partial<BridgeIface>) => updateItem(v6, 'ifaces', 'bridge:1', patch)
const allow = v6.filter.find((rule) => rule.dstPort === '80')!.id
const forward = v6.nat.find((rule) => rule.action === 'dst-nat')!.id
const dropAll = addItem(v6, 'filter', filterRule(v6, { chain: 'forward', action: 'drop' }))

const breaks: Break[] = [
  // Нет интернета
  { name: 'порт провайдера выключен', check: 'wan-link', config: updateItem(v6, 'ifaces', 'ether1', { disabled: true }), says: 'флаг X' },
  { name: 'порт провайдера в мосту', check: 'wan-link', config: addItem(v6, 'bridgePorts', { ...v6.bridgePorts[0]!, id: 'port:9', ifaceId: 'ether1' }), says: 'в мосту' },
  { name: 'DHCP Client на чужом порту', check: 'wan-address', config: updateItem(v6, 'dhcpClients', v6.dhcpClients[0]!.id, { ifaceId: 'ether5' }), says: 'searching...' },
  { name: 'DHCP Client выключен', check: 'wan-address', config: updateItem(v6, 'dhcpClients', v6.dhcpClients[0]!.id, { disabled: true }), says: 'флаг X' },
  { name: 'Add Default Route: no', check: 'default-route', config: updateItem(v6, 'dhcpClients', v6.dhcpClients[0]!.id, { addDefaultRoute: 'no' }), says: 'строки 0.0.0.0/0 нет' },
  { name: 'Add Default Route: no, роутер без интернета', check: 'router-online', config: updateItem(v6, 'dhcpClients', v6.dhcpClients[0]!.id, { addDefaultRoute: 'no' }), says: 'нет маршрута' },
  { name: 'masquerade выключен', check: 'masquerade', config: updateItem(v6, 'nat', 'nat:1', { disabled: true }), says: 'флаг X' },
  { name: 'masquerade на чужом выходе', check: 'masquerade', config: updateItem(v6, 'nat', 'nat:1', { outIfaceId: 'bridge:1' }), says: 'Out. Interface' },
  { name: 'чужой шлюз в Networks', check: 'dhcp-network', config: updateItem(v6, 'dhcpNetworks', v6.dhcpNetworks[0]!.id, { gateway: '192.168.88.2' }), says: 'не роутер' },
  { name: 'пустой шлюз в Networks', check: 'dhcp-network', config: updateItem(v6, 'dhcpNetworks', v6.dhcpNetworks[0]!.id, { gateway: '' }), says: 'Gateway пустое' },
  { name: 'Allow Remote Requests снят', check: 'dns', config: { ...v6, dns: { servers: [], allowRemoteRequests: false } }, says: 'снята' },
  { name: 'drop для всех выше остальных', check: 'lan-to-wan', config: moveBefore(dropAll, 'filter', dropAll.filter.at(-1)!.id, dropAll.filter[0]!.id), says: 'строка # 0: drop' },

  // Проброс порта
  { name: 'адрес камеры не закреплён', check: 'camera-lease', config: removeItem(v6, 'leases', v6.leases[0]!.id), says: 'флаг D' },
  { name: 'dst-nat выключен', check: 'dst-nat', config: updateItem(v6, 'nat', forward, { disabled: true }), says: 'флаг X' },
  { name: 'dst-nat ведёт в пустоту', check: 'dst-nat', config: updateItem(v6, 'nat', forward, { toAddresses: '192.168.88.77' }), says: 'никого нет' },
  { name: 'dst-nat ждёт пакет из локальной сети', check: 'dst-nat', config: updateItem(v6, 'nat', forward, { inIfaceId: 'bridge:1' }), says: 'In. Interface' },
  {
    name: 'dst-nat перехвачен правилом выше',
    check: 'dst-nat',
    config: moveBefore(addItem(v6, 'nat', natRule(v6, { chain: 'dstnat', action: 'accept' })), 'nat', 'nat:3', forward),
    says: 'перехватывает другое',
  },
  { name: 'accept ниже drop', check: 'forward-filter', config: moveBefore(v6, 'filter', allow, null), says: ': drop' },
  { name: 'в accept внешний порт', check: 'forward-filter', config: updateItem(v6, 'filter', allow, { dstPort: '8080' }), says: ': drop' },

  // Wi-Fi после VLAN Filtering
  { name: 'моста нет в Tagged', check: 'bridge-tagged', config: updateItem(v6, 'bridgeVlans', 'bridge-vlan:1', { tagged: ['ether5'] }), says: 'bridge-lan не вписан' },
  { name: 'моста нет в Tagged', check: 'bridge-tagged', config: updateItem(v7, 'bridgeVlans', 'bridge-vlan:1', { tagged: ['ether5'] }), says: 'bridge-lan не вписан', version: 'v7' },
  { name: 'строка описывает другой VLAN', check: 'bridge-tagged', config: { ...v6, bridgeVlans: [{ ...v6.bridgeVlans[0]!, vlanIds: '30' }], bridgePorts: v6.bridgePorts.map((port) => ({ ...port, pvid: 1 })) }, says: 'строки для VLAN 20 нет' },
  { name: 'PVID гостей забыли', check: 'guest-vlan', config: { ...v6, bridgePorts: v6.bridgePorts.map((port) => ({ ...port, pvid: 1 })) }, says: 'общую сеть' },
  { name: 'VLAN ID в Datapath пустой', check: 'guest-vlan', config: updateItem(v7, 'wifiDatapaths', 'wifi-dp:2', { vlanId: null }), says: 'общую сеть', version: 'v7' },
  { name: 'Wi-Fi уехал в чужой VLAN', check: 'main-wifi', config: { ...v6, bridgePorts: v6.bridgePorts.map((port) => (port.ifaceId === 'wlan1' ? { ...port, pvid: 20 } : port)) }, says: 'VLAN 20, а у моста 1' },
  { name: 'адрес гостей на мосту', check: 'vlan-address', config: updateItem(v6, 'addresses', v6.addresses[1]!.id, { ifaceId: 'bridge:1' }), says: 'адреса нет' },
  { name: 'DHCP гостей на мосту', check: 'vlan-dhcp', config: updateItem(v6, 'dhcpServers', 'dhcp:2', { ifaceId: 'bridge:1' }), says: 'сервера нет' },

  // Адрес 169.254.x.x
  { name: 'ether2 не в мосту', check: 'laptop-port', config: removeItem(v6, 'bridgePorts', 'port:1'), says: 'флаг R: порт не в мосту' },
  { name: 'ether2 не в мосту', check: 'port-in-bridge', config: removeItem(v6, 'bridgePorts', 'port:1'), says: 'в списке нет' },
  { name: 'DHCP-сервер на порту внутри моста', check: 'lan-dhcp', config: updateItem(v6, 'dhcpServers', 'dhcp:1', { ifaceId: 'ether2' }), says: 'dhcp1 стоит на ether2, а не на bridge-lan' },
  { name: 'DHCP-сервер выключен', check: 'lan-dhcp', config: updateItem(v6, 'dhcpServers', 'dhcp:1', { disabled: true }), says: 'флаг X' },
  { name: 'адрес роутера на порту внутри моста', check: 'lan-address', config: updateItem(v6, 'addresses', v6.addresses[0]!.id, { ifaceId: 'ether2' }), says: 'стоит на ether2' },
  { name: 'адрес без маски', check: 'lan-address', config: updateItem(v6, 'addresses', v6.addresses[0]!.id, { address: '192.168.88.1' }), says: 'маски нет' },
  { name: 'пул кончился', check: 'pool', config: updateItem(v6, 'pools', v6.pools[0]!.id, { ranges: '192.168.88.50' }), says: 'свободных адресов нет' },
  { name: 'ноутбук в гостевом VLAN', check: 'laptop-vlan', config: updateItem(v6, 'bridgePorts', 'port:1', { pvid: 20 }), says: 'VLAN 20, а у моста 1' },
  { name: 'порт ждёт кадры с меткой', check: 'laptop-vlan', config: updateItem(v6, 'bridgePorts', 'port:1', { frameTypes: 'admit only VLAN tagged' }), says: 'Frame Types' },
]

describe('поломки', () => {
  it.each(breaks)('$check: $name', ({ check, config, says, version = 'v6' }) => {
    const answer = askRouter(check, config, version)
    expect(answer.ok).toBe(false)
    expect(answer.text).toContain(says)
  })

  it('без VLAN Filtering чужой PVID ничего не ломает', () => {
    const config = updateItem(bridge({ vlanFiltering: false }), 'bridgePorts', 'port:1', { pvid: 20 })
    expect(askRouter('laptop-vlan', config, 'v6')).toEqual({ ok: true, text: 'VLAN Filtering выключен, метки ни на что не влияют' })
  })

  it('номер строки совпадает с колонкой # в WinBox', () => {
    const config = removeItem(v6, 'filter', allow)
    const line = config.filter.findIndex((rule) => rule.id === WAN_DROP_RULE)
    expect(askRouter('forward-filter', config, 'v6').text).toBe(`останавливает строка # ${line}: drop`)
  })
})
