import { describe, expect, it } from 'vitest'
import { addItem, moveBefore, removeItem, updateItem } from '@/core/router/edit'
import { createInitialConfig } from '@/core/router/initial'
import { addBaseFirewall, filterRule, natRule, stateAfter, stateBefore, WAN_DROP_RULE } from '@/core/router/presets'
import type { FilterRule, NatRule, RosVersion, RouterConfig } from '@/core/router/types'
import { QUESTS, type QuestId } from '@/shared/quests'
import { runProbe } from './evaluate'
import type { ProbeId, ProbeResult } from './types'

const versions: RosVersion[] = ['v6', 'v7']
const ALL: ProbeId[] = ['router-internet', 'laptop-address', 'camera-address', 'laptop-internet', 'outside-camera', 'phone-internet', 'guest-internet', 'guest-isolation']

type Change = (config: RouterConfig) => RouterConfig
const change = (...changes: Change[]): Change => (config) => changes.reduce((next, apply) => apply(next), config)
const nat = (patch: Partial<NatRule>, id = 'nat:1'): Change => (config) => updateItem(config, 'nat', id, patch)
const filter = (id: string, patch: Partial<FilterRule>): Change => (config) => updateItem(config, 'filter', id, patch)
const network = (patch: { gateway?: string; dnsServers?: string }, id = 'dhcp-net:1'): Change => (config) => updateItem(config, 'dhcpNetworks', id, patch)
const addFilter = (rule: Partial<FilterRule>, before: string | null = null): Change => (config) => {
  const item = filterRule(config, rule)
  return moveBefore(addItem(config, 'filter', item), 'filter', item.id, before)
}

/** Правило, которым квест 4 разрешает проход к камере, и правило квеста 6 против гостей. */
const ALLOW = 'filter:8'
const GUEST_DROP = 'filter:9'

function checkShape(result: ProbeResult) {
  const last = result.hops.at(-1)
  expect(result.hops.length).toBeGreaterThan(0)
  expect(result.summary).toMatch(/\.$/)
  // Все дороги в этой сети идут через роутер: соседние узлы пути связаны проводом или Wi-Fi.
  result.hops.slice(1).forEach((hop, index) => expect([hop.node, result.hops[index]?.node].filter((node) => node === 'router')).toHaveLength(1))
  if (result.stoppedAt) expect(last?.node).toBe(result.stoppedAt)
  if (result.ok) {
    expect(result.fix).toBeNull()
    expect(result.hops.every((hop) => hop.ok)).toBe(true)
  } else {
    expect(result.fix).toBeTruthy()
    expect(last?.ok).toBe(false)
    expect(result.hops.slice(0, -1).every((hop) => hop.ok)).toBe(true)
  }
}

describe.each(versions)('эталонные состояния в %s', (version) => {
  it.each(QUESTS)('квест «$title» чинит свои проверки', ({ id, probes }) => {
    for (const probe of probes) {
      expect([probe, runProbe(probe, stateBefore(id, version), version).ok]).toEqual([probe, false])
      expect([probe, runProbe(probe, stateAfter(id, version), version).ok]).toEqual([probe, true])
    }
  })

  it('после всех квестов работает всё', () => {
    expect(ALL.filter((id) => !runProbe(id, stateAfter('vlan', version), version).ok)).toEqual([])
  })

  it('путь в каждом ответе связный, а обрыв стоит последним', () => {
    const states = [createInitialConfig(), ...QUESTS.map(({ id }) => stateAfter(id, version))]
    for (const state of states) for (const id of ALL) checkShape(runProbe(id, state, version))
  })
})

it('ноутбук ходит в интернет туда и обратно через роутер', () => {
  const { hops } = runProbe('laptop-internet', stateAfter('nat', 'v6'), 'v6')
  expect(hops.map((hop) => hop.node)).toEqual(['laptop', 'router', 'internet', 'router', 'laptop'])
})

it('успешная изоляция — это пакет, остановленный на роутере', () => {
  const result = runProbe('guest-isolation', stateAfter('vlan', 'v6'), 'v6')
  expect(result).toMatchObject({ ok: true, stoppedAt: 'router', fix: null })
  expect(result.hops.map((hop) => hop.node)).toEqual(['guest', 'router'])
})

interface Case {
  name: string
  after: QuestId
  break: Change
  probe: ProbeId
  /** Где обрыв; null - пакет дошёл, хотя не должен. */
  at: ProbeResult['stoppedAt']
  summary: RegExp
  fix: RegExp
  only?: RosVersion
}

const cases: Case[] = [
  // Адрес от провайдера и маршрут
  { name: 'DHCP Client выключен', after: 'base', break: (c) => updateItem(c, 'dhcpClients', 'dhcp-client:1', { disabled: true }), probe: 'router-internet', at: 'router', summary: /DHCP Client на ether1-wan выключен/, fix: /IP > DHCP Client/ },
  { name: 'DHCP Client на чужом порту', after: 'base', break: (c) => updateItem(c, 'dhcpClients', 'dhcp-client:1', { ifaceId: 'bridge:1' }), probe: 'router-internet', at: 'router', summary: /стоит на bridge-lan/, fix: /Interface ether1-wan/ },
  { name: 'ether1 в мосту', after: 'base', break: (c) => updateItem(c, 'bridgePorts', 'port:1', { ifaceId: 'ether1' }), probe: 'router-internet', at: 'router', summary: /ether1-wan лежит внутри моста/, fix: /Bridge > Ports/ },
  { name: 'Add Default Route = no', after: 'nat', break: (c) => updateItem(c, 'dhcpClients', 'dhcp-client:1', { addDefaultRoute: 'no' }), probe: 'laptop-internet', at: 'router', summary: /маршрута в интернет нет/, fix: /Add Default Route — yes/ },
  { name: 'маршрут по умолчанию ведёт на камеру', after: 'nat', break: (c) => addItem(c, 'routes', { id: 'routes:1', dstAddress: '198.51.100.0/24', gateway: '192.168.88.50', distance: 1, checkGateway: '', disabled: false, comment: '' }), probe: 'laptop-internet', at: 'router', summary: /ушёл на 192\.168\.88\.50, а провайдер — это 203\.0\.113\.1/, fix: /IP > Routes/ },
  { name: 'роутер выбрасывает ответы на свои же запросы', after: 'base', break: change(addFilter({ chain: 'input', inIfaceId: 'ether1', action: 'drop' })), probe: 'router-internet', at: 'router', summary: /Ответ пришёл, но Firewall его выбросил/, fix: /добавь в input accept с Connection State established/ },

  // Адреса внутри сети
  { name: 'DHCP-сервер выключен', after: 'dhcp', break: (c) => updateItem(c, 'dhcpServers', 'dhcp:1', { disabled: true }), probe: 'laptop-address', at: 'router', summary: /DHCP-сервер на bridge-lan выключен/, fix: /синюю галочку/ },
  { name: 'DHCP-сервер на порту моста', after: 'dhcp', break: (c) => updateItem(c, 'dhcpServers', 'dhcp:1', { ifaceId: 'ether2' }), probe: 'laptop-address', at: 'router', summary: /стоит на ether2, а это порт внутри моста/, fix: /Interface — bridge-lan/ },
  { name: 'адрес роутера на порту моста', after: 'dhcp', break: (c) => updateItem(c, 'addresses', 'address:1', { ifaceId: 'ether2' }), probe: 'laptop-address', at: 'router', summary: /192\.168\.88\.1\/24 стоит на ether2/, fix: /Interface — bridge-lan/ },
  { name: 'адрес роутера без маски', after: 'dhcp', break: (c) => updateItem(c, 'addresses', 'address:1', { address: '192.168.88.1' }), probe: 'laptop-address', at: 'router', summary: /Маска у адреса роутера на bridge-lan слишком узкая/, fix: /IP > Addresses.*192\.168\.88\.1\/24/ },
  { name: 'порт не в мосту', after: 'dhcp', break: (c) => removeItem(c, 'bridgePorts', 'port:1'), probe: 'laptop-address', at: 'router', summary: /Порт ether2 не в мосту/, fix: /Interface ether2, Bridge bridge-lan/ },
  { name: 'аренда камеры не закреплена', after: 'dhcp', break: (c) => ({ ...c, leases: [] }), probe: 'camera-address', at: 'router', summary: /адрес не закреплён/, fix: /Make Static/ },
  { name: 'аренда камеры из чужой сети', after: 'dhcp', break: (c) => updateItem(c, 'leases', 'lease:1', { address: '192.168.1.50' }), probe: 'camera-address', at: 'router', summary: /сеть роутера здесь 192\.168\.88\.0\/24/, fix: /Leases/ },

  // Шлюз и DNS
  { name: 'нет шлюза в Networks', after: 'nat', break: network({ gateway: '' }), probe: 'laptop-internet', at: 'laptop', summary: /шлюз не указан/, fix: /Networks, запись 192\.168\.88\.0\/24: Gateway 192\.168\.88\.1/ },
  { name: 'шлюзом вписана камера', after: 'nat', break: network({ gateway: '192.168.88.50' }), probe: 'laptop-internet', at: 'laptop', summary: /вписан 192\.168\.88\.50, а роутер — это 192\.168\.88\.1/, fix: /Gateway 192\.168\.88\.1/ },
  { name: 'Allow Remote Requests снят', after: 'nat', break: (c) => ({ ...c, dns: { ...c.dns, allowRemoteRequests: false } }), probe: 'laptop-internet', at: 'router', summary: /Роутер молчит на вопрос, где site\.example/, fix: /Allow Remote Requests/ },
  { name: 'DNS-сервером вписана камера', after: 'nat', break: network({ dnsServers: '192.168.88.50' }), probe: 'laptop-internet', at: 'laptop', summary: /это камера/, fix: /DNS Servers 192\.168\.88\.1/ },
  { name: 'роутер спрашивает DNS у самого себя', after: 'nat', break: (c) => change((x) => updateItem(x, 'dhcpClients', 'dhcp-client:1', { usePeerDns: false }), (x) => ({ ...x, dns: { ...x.dns, servers: ['192.168.88.1'] } }))(c), probe: 'laptop-internet', at: 'router', summary: /это сам роутер/, fix: /Servers/ },
  { name: 'Firewall не пускает вопросы DNS от гостей', after: 'vlan', break: addFilter({ chain: 'input', inIfaceId: 'bridge:1', not: ['inIfaceId'], action: 'drop' }, 'filter:4'), probe: 'guest-internet', at: 'router', summary: /не пустил к роутеру вопрос гостя/, fix: /input, udp, Dst\. Port 53, In\. Interface vlan20-guest, accept\. Поставь выше #3/ },

  // Выход в интернет
  { name: 'masquerade выключен', after: 'nat', break: nat({ disabled: true }), probe: 'laptop-internet', at: 'internet', summary: /не подменил адрес: в интернете серому адресу 192\.168\.88\.254 никто не ответит/, fix: /правило #0 выключено/ },
  { name: 'masquerade смотрит на мост', after: 'nat', break: nat({ outIfaceId: 'bridge:1' }), probe: 'laptop-internet', at: 'internet', summary: /не подменил адрес/, fix: /Out\. Interface — bridge-lan, а пакет выходит через ether1-wan/ },
  { name: 'src-nat с чужим адресом', after: 'nat', break: nat({ action: 'src-nat', toAddresses: '203.0.113.99' }), probe: 'laptop-internet', at: 'internet', summary: /подставил адрес 203\.0\.113\.99/, fix: /masquerade/ },
  { name: 'drop для всего из интернета выше accept established', after: 'forward', break: (c) => moveBefore(c, 'filter', WAN_DROP_RULE, 'filter:5'), probe: 'laptop-internet', at: 'router', summary: /Ответ пришёл, но Firewall его выбросил: сработало правило #4 «drop all from WAN to LAN»/, fix: /правило #4 срабатывает раньше\. Перетащи #5 выше него/ },
  { name: 'accept стоит на порту моста, а ниже общий запрет', after: 'nat', break: change(addFilter({ inIfaceId: 'ether2', action: 'accept' }), addFilter({ action: 'drop' })), probe: 'laptop-internet', at: 'router', summary: /не выпустил пакет ноутбука: сработало правило #1/, fix: /правило #0: In\. Interface — ether2, но это порт внутри моста\. Поставь bridge-lan/ },
  { name: 'вопрос DNS застрял на таком же правиле в input', after: 'nat', break: change(addFilter({ chain: 'input', inIfaceId: 'ether2', action: 'accept' }), addFilter({ chain: 'input', action: 'drop' })), probe: 'laptop-internet', at: 'router', summary: /вопрос ноутбука про адрес сайта/, fix: /правило #0: In\. Interface — ether2, но это порт внутри моста/ },
  { name: 'запрет на выход из дома', after: 'forward', break: addFilter({ inIfaceId: 'bridge:1', action: 'reject' }), probe: 'laptop-internet', at: 'router', summary: /не выпустил пакет ноутбука/, fix: /выключи правило #8 или поставь выше него accept для bridge-lan/ },
  { name: 'dst-nat без условий перехватывает и домашний трафик', after: 'nat', break: (c) => addItem(c, 'nat', natRule(c, { chain: 'dstnat', protocol: 'tcp', action: 'dst-nat', toAddresses: '192.168.88.50' })), probe: 'laptop-internet', at: 'router', summary: /поймало пакет ноутбука/, fix: /In\. Interface ether1-wan/ },

  // Проброс порта
  { name: 'проброс выключен', after: 'forward', break: nat({ disabled: true }, 'nat:2'), probe: 'outside-camera', at: 'router', summary: /роутер не знает/, fix: /правило #1 выключено/ },
  { name: 'проброс по udp', after: 'forward', break: nat({ protocol: 'udp' }, 'nat:2'), probe: 'outside-camera', at: 'router', summary: /роутер не знает/, fix: /Protocol — 17 \(udp\), а нужен 6 \(tcp\)/ },
  { name: 'проброс ждёт порт 80 снаружи', after: 'forward', break: nat({ dstPort: '80' }, 'nat:2'), probe: 'outside-camera', at: 'router', summary: /роутер не знает/, fix: /Dst\. Port — 80, а пакет идёт на порт 8080/ },
  { name: 'проброс на порту моста', after: 'forward', break: nat({ inIfaceId: 'ether3' }, 'nat:2'), probe: 'outside-camera', at: 'router', summary: /роутер не знает/, fix: /In\. Interface — ether3, но это порт внутри моста\. Поставь ether1-wan/ },
  { name: 'To Addresses чужой', after: 'forward', break: nat({ toAddresses: '192.168.88.254' }, 'nat:2'), probe: 'outside-camera', at: 'router', summary: /это ноутбук\. Адрес камеры сейчас 192\.168\.88\.50/, fix: /To Addresses 192\.168\.88\.50/ },
  { name: 'камера без закреплённого адреса уехала', after: 'forward', break: (c) => ({ ...c, leases: [] }), probe: 'outside-camera', at: 'router', summary: /ведёт на 192\.168\.88\.50, а там никого нет/, fix: /Make Static и поставь ей Address 192\.168\.88\.50/ },
  { name: 'To Ports пустой, Firewall закрыт', after: 'forward', break: nat({ toPorts: '' }, 'nat:2'), probe: 'outside-camera', at: 'router', summary: /To Ports пустое, порт остался 8080, а камера отвечает только на порту 80/, fix: /To Ports 80/ },
  { name: 'To Ports пустой, Firewall открыт', after: 'forward', break: change(nat({ toPorts: '' }, 'nat:2'), (c) => ({ ...c, filter: [] })), probe: 'outside-camera', at: 'camera', summary: /камера отвечает только на порту 80/, fix: /To Ports 80/ },
  { name: 'в фильтре порт 8080 вместо 80', after: 'forward', break: filter(ALLOW, { dstPort: '8080' }), probe: 'outside-camera', at: 'router', summary: /Firewall не пустил пакет к камере: сработало правило #7 «drop all from WAN to LAN»/, fix: /правило #6: Dst\. Port — 8080, а после подмены на пакете порт 80/ },
  { name: 'в фильтре белый адрес вместо внутреннего', after: 'forward', break: filter(ALLOW, { dstAddress: '203.0.113.10' }), probe: 'outside-camera', at: 'router', summary: /не пустил/, fix: /Dst\. Address — 203\.0\.113\.10, а после подмены на пакете 192\.168\.88\.50/ },
  { name: 'accept ниже drop', after: 'forward', break: (c) => moveBefore(c, 'filter', ALLOW, null), probe: 'outside-camera', at: 'router', summary: /не пустил/, fix: /правило #6 срабатывает раньше\. Перетащи #7 выше него/ },
  { name: 'accept в chain input', after: 'forward', break: filter(ALLOW, { chain: 'input' }), probe: 'outside-camera', at: 'router', summary: /не пустил/, fix: /Chain — input, а этот пакет идёт через forward/ },
  { name: 'accept с портом моста в Out. Interface', after: 'forward', break: filter(ALLOW, { outIfaceId: 'ether3' }), probe: 'outside-camera', at: 'router', summary: /не пустил/, fix: /Out\. Interface — ether3, но это порт внутри моста\. Поставь bridge-lan/ },
  { name: 'разрешения для камеры нет, а чужое правило есть', after: 'forward', break: change((c) => removeItem(c, 'filter', ALLOW), addFilter({ chain: 'input', protocol: 'udp', dstPort: '53', action: 'accept' })), probe: 'outside-camera', at: 'router', summary: /не пустил/, fix: /Dst\. Port 80, accept\. Поставь выше #6/ },
  { name: 'у камеры нет шлюза', after: 'forward', break: network({ gateway: '' }), probe: 'outside-camera', at: 'camera', summary: /Камера не знает, через кого отправлять пакеты наружу/, fix: /Networks/ },

  // Wi-Fi
  { name: 'радио выключено', after: 'wifi', break: (c) => updateItem(updateItem(c, 'ifaces', 'wlan1', { disabled: true }), 'ifaces', 'wifi1', { disabled: true }), probe: 'phone-internet', at: 'phone', summary: /(wlan1|wifi1) выключен/, fix: /синюю галочку/ },
  { name: 'открытый Wi-Fi', after: 'wifi', only: 'v6', break: (c) => updateItem(c, 'ifaces', 'wlan1', { securityProfileId: 'sec-profile:default' }), probe: 'phone-internet', at: 'phone', summary: /Сеть на wlan1 открыта: пароля нет/, fix: /Security Profile — home-wifi/ },
  { name: 'открытый Wi-Fi', after: 'wifi', only: 'v7', break: (c) => updateItem(c, 'wifiConfigurations', 'wifi-cfg:1', { securityId: null }), probe: 'phone-internet', at: 'phone', summary: /Сеть на wifi1 открыта: пароля нет/, fix: /выбери Security home-sec/ },
  { name: 'Wi-Fi не добавлен в мост', after: 'wifi', only: 'v6', break: (c) => removeItem(c, 'bridgePorts', 'port:5'), probe: 'phone-internet', at: 'router', summary: /Интерфейс wlan1 не в мосту/, fix: /Interface wlan1, Bridge bridge-lan/ },
  { name: 'в Datapath нет моста', after: 'wifi', only: 'v7', break: (c) => updateItem(c, 'wifiDatapaths', 'wifi-dp:1', { bridgeId: null }), probe: 'phone-internet', at: 'router', summary: /Интерфейс wifi1 не в мосту/, fix: /WiFi > Datapath/ },

  // Гости и VLAN
  { name: 'мост не в Tagged', after: 'vlan', break: (c) => updateItem(c, 'bridgeVlans', 'bridge-vlan:1', { tagged: ['ether5'] }), probe: 'guest-internet', at: 'router', summary: /моста нет в Tagged для VLAN 20/, fix: /VLAN IDs 20: добавь bridge-lan в Tagged/ },
  { name: 'точка гостей вписана в Tagged вместо Untagged', after: 'vlan', only: 'v6', break: (c) => updateItem(c, 'bridgeVlans', 'bridge-vlan:1', { tagged: ['bridge:1', 'ether5', 'vap:1'], untagged: [] }), probe: 'guest-internet', at: 'router', summary: /ответы уходят с меткой/, fix: /перенеси wlan-guest из Tagged в Untagged/ },
  { name: 'мост принимает только кадры с меткой', after: 'vlan', break: (c) => updateItem(c, 'ifaces', 'bridge:1', { frameTypes: 'admit only VLAN tagged' }), probe: 'laptop-internet', at: 'router', summary: /самому роутеру он их не отдаёт/, fix: /Frame Types — admit all/ },
  { name: 'VLAN Filtering выключен', after: 'vlan', only: 'v6', break: (c) => updateItem(c, 'ifaces', 'bridge:1', { vlanFiltering: false }), probe: 'guest-isolation', at: null, summary: /в одной сети с домашними/, fix: /поставь галочку VLAN Filtering/ },
  { name: 'PVID гостей не поставлен', after: 'vlan', only: 'v6', break: (c) => updateItem(c, 'bridgePorts', 'port:6', { pvid: 1 }), probe: 'guest-isolation', at: null, summary: /в одной сети/, fix: /wlan-guest > вкладка VLAN: PVID 20/ },
  { name: 'VLAN ID в Datapath пустой', after: 'vlan', only: 'v7', break: (c) => updateItem(c, 'wifiDatapaths', 'wifi-dp:2', { vlanId: null }), probe: 'guest-isolation', at: null, summary: /в одной сети/, fix: /впиши VLAN ID 20/ },
  { name: 'ноутбук уехал в гостевую сеть', after: 'vlan', break: (c) => updateItem(c, 'bridgePorts', 'port:1', { pvid: 20 }), probe: 'guest-isolation', at: null, summary: /открывает ноутбук/, fix: /ether2 > вкладка VLAN: верни PVID 1/ },
  { name: 'запрет для гостей удалён', after: 'vlan', break: (c) => removeItem(c, 'filter', GUEST_DROP), probe: 'guest-isolation', at: null, summary: /из vlan20-guest в bridge-lan/, fix: /In\. Interface vlan20-guest, Out\. Interface bridge-lan, Action drop/ },
  { name: 'запрет для гостей выключен', after: 'vlan', break: filter(GUEST_DROP, { disabled: true }), probe: 'guest-isolation', at: null, summary: /ни одно правило не остановило пакет из vlan20-guest в bridge-lan/, fix: /правило #8 выключено/ },
  { name: 'запрет для гостей стоит на интерфейсе Wi-Fi', after: 'vlan', break: filter(GUEST_DROP, { inIfaceId: 'vap:1' }), probe: 'guest-isolation', at: null, summary: /ни одно правило не остановило пакет из vlan20-guest в bridge-lan/, fix: /порт внутри моста\. Поставь vlan20-guest/ },
  { name: 'запрет для гостей в chain input', after: 'vlan', break: filter(GUEST_DROP, { chain: 'input', outIfaceId: '' }), probe: 'guest-isolation', at: null, summary: /ни одно правило не остановило пакет из vlan20-guest в bridge-lan/, fix: /Chain — input, а этот пакет идёт через forward/ },
  { name: 'запрет для гостей только по tcp', after: 'vlan', break: filter(GUEST_DROP, { protocol: 'tcp' }), probe: 'guest-isolation', at: null, summary: /ни одно правило не остановило пакет из vlan20-guest в bridge-lan/, fix: /очисти Protocol и Dst\. Port/ },
  { name: 'accept для гостей выше запрета', after: 'vlan', break: addFilter({ inIfaceId: 'vlan:1', action: 'accept' }, GUEST_DROP), probe: 'guest-isolation', at: null, summary: /ни одно правило не остановило пакет из vlan20-guest в bridge-lan/, fix: /правило #8 срабатывает раньше\. Перетащи #9 выше него/ },
]

describe('поломки: место обрыва, причина и куда идти в WinBox', () => {
  for (const item of cases) {
    it.each(item.only ? [item.only] : versions)(`${item.name}: ${item.probe} в %s`, (version) => {
      const result = runProbe(item.probe, item.break(stateAfter(item.after, version)), version)
      checkShape(result)
      expect(result.ok).toBe(false)
      expect(result.stoppedAt).toBe(item.at)
      expect(result.summary).toMatch(item.summary)
      expect(result.fix).toMatch(item.fix)
    })
  }
})

describe('что ломаться не должно', () => {
  const works = (probe: ProbeId, config: RouterConfig, version: RosVersion = 'v6') => expect(runProbe(probe, config, version)).toMatchObject({ ok: true })

  it('без Allow Remote Requests сайт открывается, если устройствам раздать 8.8.8.8', () => {
    const config = network({ dnsServers: '8.8.8.8' })(stateAfter('nat', 'v6'))
    works('laptop-internet', { ...config, dns: { ...config.dns, allowRemoteRequests: false } })
  })

  it('белый адрес и маршрут можно вписать руками, без DHCP Client', () => {
    let config: RouterConfig = { ...stateAfter('nat', 'v6'), dhcpClients: [] }
    config = addItem(config, 'addresses', { id: 'address:9', address: '203.0.113.10/24', network: '203.0.113.0', ifaceId: 'ether1', disabled: false, comment: '' })
    config = addItem(config, 'routes', { id: 'routes:1', dstAddress: '0.0.0.0/0', gateway: '203.0.113.1', distance: 1, checkGateway: '', disabled: false, comment: '' })
    works('router-internet', config)
    works('laptop-internet', { ...config, dns: { servers: ['1.1.1.1'], allowRemoteRequests: true } })
  })

  it('без VLAN Filtering гость остаётся в интернете, хоть и попадает в домашнюю сеть', () => {
    works('guest-internet', updateItem(stateAfter('vlan', 'v6'), 'ifaces', 'bridge:1', { vlanFiltering: false }))
  })

  it('для проброшенного хватает правила с Connection NAT State dstnat', () => {
    works('outside-camera', filter(ALLOW, { dstAddress: '', protocol: '', dstPort: '', connectionNatState: ['dstnat'] })(stateAfter('forward', 'v7')), 'v7')
  })

  it('masquerade без Out. Interface спасает камеру без шлюза: запрос приходит к ней от самого роутера', () => {
    works('outside-camera', change(network({ gateway: '' }), nat({ outIfaceId: '' }))(stateAfter('forward', 'v6')))
  })

  it('redirect для DNS не мешает устройствам с чужим DNS-сервером', () => {
    const config = network({ dnsServers: '8.8.8.8' })(stateAfter('nat', 'v6'))
    works('laptop-internet', addItem(config, 'nat', natRule(config, { chain: 'dstnat', protocol: 'udp', dstPort: '53', action: 'redirect' })))
  })

  it('базовая защита сама по себе никого не отрезает', () => {
    for (const version of versions) {
      const config = addBaseFirewall(stateAfter('nat', version))
      works('router-internet', config, version)
      works('laptop-internet', config, version)
    }
  })
})
