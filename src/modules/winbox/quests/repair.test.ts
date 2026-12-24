import { beforeEach, expect, it } from 'vitest'
import { removeItem, updateItem } from '@/core/router/edit'
import { stateAfter } from '@/core/router/presets'
import type { CollectionKey, ItemOf, RosVersion, RouterConfig } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import type { QuestId } from '@/shared/quests'
import { useApp } from '@/store'
import { currentSnapshot, startQuest } from '../engine/actions'
import { finishQuest } from '../engine/driver'
import { questDef } from '../engine/lookup'
import { questProgress } from '../engine/progress'

/**
 * Ученик ошибся: тренер объясняет ошибку, а подсветка ведёт к испорченной записи. Нажимаем «Показать» до конца
 * и должны получить тот же роутер, что и без ошибки. Квест 1 так же проверен в base.test.ts.
 */
type Spoil = (config: RouterConfig) => RouterConfig
const set = <K extends CollectionKey>(key: K, id: string, patch: Partial<ItemOf<K>>): Spoil => (config) => updateItem(config, key, id, patch)
const drop = (key: CollectionKey, id: string): Spoil => (config) => removeItem(config, key, id)
const both = (...steps: Spoil[]): Spoil => (config) => steps.reduce((next, step) => step(next), config)

const FORWARD = 'nat:2'
const PASS = 'filter:8'
const WALL = 'filter:9'

const cases: [QuestId, RosVersion, string, Spoil, RegExp][] = [
  ['dhcp', 'v6', 'сервер выключен', set('dhcpServers', 'dhcp:1', { disabled: true }), /Сервер выключен/],
  ['dhcp', 'v7', 'перепутан шлюз', set('dhcpNetworks', 'dhcp-net:1', { gateway: '192.168.88.2' }), /Gateway.*192[.]168[.]88[.]2/],
  ['dhcp', 'v6', 'не тот DNS', set('dhcpNetworks', 'dhcp-net:1', { dnsServers: PLAN.ispDns }), /DNS Servers/],
  ['dhcp', 'v7', 'другой пул', set('pools', 'pool:1', { ranges: '192.168.88.2-192.168.88.254' }), /IP > Pool/],

  ['nat', 'v6', 'не тот Action', set('nat', 'nat:1', { action: 'accept' }), /что-то не то/],
  ['nat', 'v7', 'не тот интерфейс', set('nat', 'nat:1', { outIfaceId: 'bridge:1' }), /что-то не то/],
  ['nat', 'v6', 'правило выключено', set('nat', 'nat:1', { disabled: true }), /выключена/],
  ['nat', 'v7', 'случайный «!»', set('nat', 'nat:1', { not: ['outIfaceId'] }), /«!»/],

  ['forward', 'v7', 'случайный «!» в NAT', set('nat', FORWARD, { not: ['dstPort'] }), /«!»/],
  ['forward', 'v6', 'забыт To Ports', set('nat', FORWARD, { toPorts: '' }), /To Ports/],
  ['forward', 'v7', 'порт 8080 в фильтре', set('filter', PASS, { dstPort: PLAN.forwardOuterPort }), /Сначала роутер переклеивает адрес/],
  ['forward', 'v6', 'пропуск выключен', set('filter', PASS, { disabled: true }), /выключена/],

  ['wifi', 'v6', 'профиль без защиты', set('securityProfiles', 'sec-profile:1', { mode: 'none' }), /защита в нём не готова/],
  ['wifi', 'v7', 'короткий пароль', set('wifiSecurities', 'wifi-sec:1', { passphrase: '1234' }), /защита в нём не готова/],
  ['wifi', 'v7', 'канал не того радио', set('wifiChannels', 'wifi-ch:1', { band: '2ghz-ax', frequency: '2412' }), /радио на 5 ГГц/],
  ['wifi', 'v7', 'пустой Datapath', set('wifiDatapaths', 'wifi-dp:1', { bridgeId: null }), /ведёт не туда/],
  ['wifi', 'v7', 'в карточке нет пароля', set('wifiConfigurations', 'wifi-cfg:1', { securityId: null }), /чего-то не хватает/],

  ['vlan', 'v6', 'у гостей домашний пароль', set('securityProfiles', 'sec-profile:2', { wpa2Key: PLAN.wifiPassword }), /тот же пароль, что и дома/],
  ['vlan', 'v6', 'гостевая сеть без пароля', set('ifaces', 'vap:1', { securityProfileId: 'sec-profile:default' }), /без пароля/],
  ['vlan', 'v6', 'имя сети как дома', set('ifaces', 'vap:1', { ssid: PLAN.ssid }), /такое же, как дома/],
  ['vlan', 'v6', 'точка на выключенном радио', set('ifaces', 'vap:1', { masterId: 'wlan2' }), /wlan2, а это радио выключено/],
  ['vlan', 'v6', 'радио wlan1 выключено', set('ifaces', 'wlan1', { disabled: true }), /Включи его синей галочкой/],
  ['vlan', 'v6', 'две наклейки', set('ifaces', 'vap:1', { vlanMode: 'use tag' }), /Верни no tag/],
  ['vlan', 'v6', 'забыт PVID', set('bridgePorts', 'port:6', { pvid: 1 }), /PVID у него 1/],
  ['vlan', 'v6', 'порт ждёт наклейку', set('bridgePorts', 'port:6', { frameTypes: 'admit only VLAN tagged' }), /Frame Types: admit all/],
  ['vlan', 'v6', 'мост не в Tagged', set('bridgeVlans', 'bridge-vlan:1', { tagged: ['ether5'] }), /В Tagged нет самого bridge-lan/],
  ['vlan', 'v7', 'мост не в Tagged', set('bridgeVlans', 'bridge-vlan:1', { tagged: ['ether5'] }), /В Tagged нет самого bridge-lan/],
  ['vlan', 'v6', 'точка в Tagged вместо Untagged', set('bridgeVlans', 'bridge-vlan:1', { tagged: ['bridge:1', 'ether5', 'vap:1'], untagged: [] }), /Его место в Untagged/],
  ['vlan', 'v7', 'точка в Untagged', set('bridgeVlans', 'bridge-vlan:1', { untagged: ['vap:1'] }), /занимается Datapath/],
  ['vlan', 'v6', 'чужой номер в таблице', set('bridgeVlans', 'bridge-vlan:1', { vlanIds: '1' }), /В записи VLAN 1/],
  ['vlan', 'v7', 'нет номера в Datapath', set('wifiDatapaths', 'wifi-dp:2', { vlanId: null }), /VLAN ID пустое/],
  ['vlan', 'v7', 'в карточке домашний Datapath', set('wifiConfigurations', 'wifi-cfg:2', { datapathId: 'wifi-dp:1' }), /не тот Datapath/],
  ['vlan', 'v7', 'в карточке нет пароля', set('wifiConfigurations', 'wifi-cfg:2', { securityId: null }), /без пароля/],
  ['vlan', 'v7', 'точка без радио', set('ifaces', 'vap:1', { masterId: '' }), /Master Interface пустое/],
  ['vlan', 'v7', 'точка без карточки', set('ifaces', 'vap:1', { configurationId: null }), /не знает, какая она/],
  ['vlan', 'v7', 'своё имя перебивает карточку', set('ifaces', 'vap:1', { ssid: PLAN.ssid }), /важнее карточки/],
  ['vlan', 'v7', 'VLAN висит на порту провайдера', set('ifaces', 'vlan:1', { parentId: 'ether1' }), /висит на ether1-wan/],
  ['vlan', 'v6', 'VLAN ID остался 1', set('ifaces', 'vlan:1', { vlanId: 1 }), /VLAN ID 1/],
  ['vlan', 'v6', 'адрес на мосту', set('addresses', 'address:2', { ifaceId: 'bridge:1' }), /Адрес висит на bridge-lan, а нужен на vlan20-guest/],
  ['vlan', 'v7', 'адрес без маски', set('addresses', 'address:2', { address: '192.168.20.1/32', network: '192.168.20.1' }), /маска \/32/],
  ['vlan', 'v7', 'гостям чужой шлюз', set('dhcpNetworks', 'dhcp-net:2', { gateway: PLAN.lanGateway }), /Gateway.*192[.]168[.]88[.]1/],
  ['vlan', 'v6', 'сервер гостей на порту провайдера', both(set('dhcpServers', 'dhcp:2', { ifaceId: 'ether1' }), drop('pools', 'pool:2'), drop('dhcpNetworks', 'dhcp-net:2')), /Сервер создан на ether1-wan, а нужен на vlan20-guest/],
  ['vlan', 'v6', 'запрет наоборот', set('filter', WALL, { inIfaceId: 'bridge:1', outIfaceId: 'vlan:1' }), /Направление перепутано/],
  ['vlan', 'v7', 'закрыли и интернет', set('filter', WALL, { outIfaceId: '' }), /даже интернет/],
  ['vlan', 'v7', 'accept вместо drop', set('filter', WALL, { action: 'accept' }), /нужен drop/],
  ['vlan', 'v7', 'запрет в цепочке input', set('filter', WALL, { chain: 'input', outIfaceId: '' }), /Правило стоит в input/],
  ['vlan', 'v6', 'запрет только на ping', set('filter', WALL, { protocol: 'icmp' }), /лишние условия/],
]

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

/** Квест идёт, а роутер уже в таком состоянии. «Понятно» на шагах «посмотри» нажато. */
function resume(id: QuestId, version: RosVersion, config: RouterConfig) {
  startQuest(id, version)
  for (const stage of questDef(id, version).stages) if (!stage.goal) for (const step of stage.steps) useApp.getState().confirmStep(step.id)
  useApp.getState().loadConfig(config)
  const { mistake, step } = questProgress(questDef(id, version), currentSnapshot())
  return { mistake, step }
}

/** Запись, которую удалили и создали заново, стоит в конце списка: порядок интерфейсов значения не имеет. */
const sorted = (config: RouterConfig) => ({ ...config, ifaces: config.ifaces.toSorted((a, b) => a.id.localeCompare(b.id)) })

it.each(cases)('%s %s, %s: тренер объясняет, «Показать» исправляет', (id, version, _name, spoil, text) => {
  const good = stateAfter(id, version)
  const { mistake, step } = resume(id, version, spoil(good))
  expect(mistake).toMatch(text)
  // Те же правила письма, что и для остальных текстов (all.test.ts): тире, «ёлочки», без восклицаний.
  expect(mistake).not.toMatch(/ - |"|!(?!»)|undefined|null/)
  // Заголовок зовёт исправить запись, а не создать новую.
  expect(step.instead?.(currentSnapshot())).toMatch(/эту запись/)
  finishQuest()
  expect(sorted(useApp.getState().config)).toEqual(sorted(good))
})

it('правильный роутер замечаний не вызывает, и квест сразу закрывается', () => {
  for (const id of ['dhcp', 'nat', 'wifi', 'vlan'] as const) {
    for (const version of ['v6', 'v7'] as const) {
      expect(resume(id, version, stateAfter(id, version)).mistake, `${id}:${version}`).toBeNull()
    }
  }
})
