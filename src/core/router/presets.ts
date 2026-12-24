import { MAC, PLAN } from '@/shared/net/plan'
import { QUESTS, type QuestId } from '@/shared/quests'
import { addItem, moveBefore, nextId, updateItem } from './edit'
import { BRIDGE_MAC, createInitialConfig } from './initial'
import { careStep } from './steps/care'
import { queueStep } from './steps/queue'
import { secureStep } from './steps/secure'
import { vpnStep } from './steps/vpn'
import type { BridgePort, FilterRule, NatRule, RosVersion, RouterConfig, RuleMatcher } from './types'

/**
 * Эталонные состояния роутера: каким он должен стать после каждого квеста.
 * Квесты готовят ими роутер перед стартом, а тесты сверяют с ними то, что наделано мышкой в окнах.
 */
export const EMPTY_MATCHER: RuleMatcher = {
  chain: '',
  srcAddress: '',
  dstAddress: '',
  protocol: '',
  srcPort: '',
  dstPort: '',
  inIfaceId: '',
  outIfaceId: '',
  not: [],
}

export const NEW_PORT: Omit<BridgePort, 'id' | 'ifaceId' | 'bridgeId'> = {
  pvid: 1,
  frameTypes: 'admit all',
  ingressFiltering: false,
  disabled: false,
  comment: '',
}

export const BRIDGE = 'bridge:1'
/** Интерфейс гостевой сети после квеста 6. */
export const GUEST_VLAN = 'vlan:1'

/** Что меняет в настройках один квест. */
export type RouterStep = (config: RouterConfig, version: RosVersion) => RouterConfig

export function natRule(config: RouterConfig, rule: Partial<NatRule>): NatRule {
  return { ...EMPTY_MATCHER, id: nextId(config, 'nat'), chain: 'srcnat', action: 'accept', toAddresses: '', toPorts: '', log: false, logPrefix: '', disabled: false, comment: '', ...rule }
}

export function filterRule(config: RouterConfig, rule: Partial<FilterRule>): FilterRule {
  return { ...EMPTY_MATCHER, id: nextId(config, 'filter'), chain: 'forward', connectionState: [], connectionNatState: [], action: 'accept', log: false, logPrefix: '', disabled: false, comment: '', ...rule }
}

function addPort(config: RouterConfig, ifaceId: string, version: RosVersion, patch: Partial<BridgePort> = {}): RouterConfig {
  return addItem(config, 'bridgePorts', { ...NEW_PORT, id: nextId(config, 'bridgePorts', 'port'), ifaceId, bridgeId: BRIDGE, ingressFiltering: version === 'v7', ...patch })
}

/** То, что делает мастер DHCP Setup за один проход. */
export function applyDhcpSetup(config: RouterConfig, setup: { ifaceId: string; network: string; gateway: string; pool: string; dns: string; leaseTime: string }): RouterConfig {
  const poolId = nextId(config, 'pools', 'pool')
  const serverId = nextId(config, 'dhcpServers', 'dhcp')
  const free = (names: string[], prefix: string, from: number): string => {
    let n = from
    while (names.includes(`${prefix}${n}`)) n++
    return `${prefix}${n}`
  }
  let next = addItem(config, 'pools', { id: poolId, name: free(config.pools.map((pool) => pool.name), 'dhcp_pool', 0), ranges: setup.pool, disabled: false, comment: '' })
  next = addItem(next, 'dhcpNetworks', { id: nextId(next, 'dhcpNetworks', 'dhcp-net'), address: setup.network, gateway: setup.gateway, dnsServers: setup.dns, disabled: false, comment: '' })
  return addItem(next, 'dhcpServers', { id: serverId, name: free(config.dhcpServers.map((server) => server.name), 'dhcp', 1), ifaceId: setup.ifaceId, leaseTime: setup.leaseTime, poolId, disabled: false, comment: '' })
}

/** Базовая защита, как на заводской конфигурации, но с простым «закрыть всё из интернета» в конце. */
export function addBaseFirewall(config: RouterConfig): RouterConfig {
  if (config.filter.length > 0) return config
  const answers: FilterRule['connectionState'] = ['established', 'related', 'untracked']
  const rules: Partial<FilterRule>[] = [
    { chain: 'input', connectionState: answers, action: 'accept', comment: 'accept established,related,untracked' },
    { chain: 'input', connectionState: ['invalid'], action: 'drop', comment: 'drop invalid' },
    { chain: 'input', protocol: 'icmp', action: 'accept', comment: 'accept ICMP' },
    { chain: 'input', inIfaceId: 'ether1', action: 'drop', comment: 'drop all from WAN to router' },
    { chain: 'forward', connectionState: answers, action: 'accept', comment: 'accept established,related,untracked' },
    { chain: 'forward', connectionState: ['invalid'], action: 'drop', comment: 'drop invalid' },
    { chain: 'forward', inIfaceId: 'ether1', action: 'drop', comment: 'drop all from WAN to LAN' },
  ]
  return rules.reduce((next, rule) => addItem(next, 'filter', filterRule(next, rule)), config)
}

/** id последнего правила базовой защиты: разрешающие правила должны стоять выше него. */
export const WAN_DROP_RULE = 'filter:7'

const steps: Record<QuestId, RouterStep> = {
  base: (config, version) => {
    let next = updateItem(config, 'ifaces', 'ether1', { name: PLAN.wanName })
    next = addItem(next, 'ifaces', { id: BRIDGE, kind: 'bridge', name: PLAN.bridgeName, mac: BRIDGE_MAC, protocolMode: 'RSTP', vlanFiltering: false, pvid: 1, frameTypes: 'admit all', ingressFiltering: version === 'v7', disabled: false, comment: '' })
    for (const id of ['ether2', 'ether3', 'ether4', 'ether5']) next = addPort(next, id, version)
    next = addItem(next, 'addresses', { id: nextId(next, 'addresses', 'address'), address: PLAN.lanAddress, network: '192.168.88.0', ifaceId: BRIDGE, disabled: false, comment: '' })
    next = addItem(next, 'dhcpClients', { id: nextId(next, 'dhcpClients', 'dhcp-client'), ifaceId: 'ether1', usePeerDns: true, usePeerNtp: true, addDefaultRoute: 'yes', disabled: false, comment: '' })
    return { ...next, dns: { ...next.dns, allowRemoteRequests: true } }
  },
  dhcp: (config, version) => {
    const next = applyDhcpSetup(config, { ifaceId: BRIDGE, network: PLAN.lanNetwork, gateway: PLAN.lanGateway, pool: PLAN.lanPool, dns: PLAN.lanGateway, leaseTime: version === 'v6' ? '00:10:00' : '00:30:00' })
    return addItem(next, 'leases', { id: nextId(next, 'leases', 'lease'), address: PLAN.cameraAddress, mac: MAC.camera, serverId: 'dhcp:1', disabled: false, comment: '' })
  },
  nat: (config) => addItem(config, 'nat', natRule(config, { chain: 'srcnat', outIfaceId: 'ether1', action: 'masquerade' })),
  forward: (config) => {
    let next = addBaseFirewall(config)
    next = addItem(next, 'nat', natRule(next, { chain: 'dstnat', protocol: 'tcp', dstPort: PLAN.forwardOuterPort, inIfaceId: 'ether1', action: 'dst-nat', toAddresses: PLAN.cameraAddress, toPorts: PLAN.forwardInnerPort }))
    const allow = filterRule(next, { chain: 'forward', dstAddress: PLAN.cameraAddress, protocol: 'tcp', dstPort: PLAN.forwardInnerPort, inIfaceId: 'ether1', action: 'accept' })
    return moveBefore(addItem(next, 'filter', allow), 'filter', allow.id, WAN_DROP_RULE)
  },
  wifi: (config, version) => {
    if (version === 'v6') {
      let next = addItem(config, 'securityProfiles', { id: nextId(config, 'securityProfiles', 'sec-profile'), name: 'home-wifi', mode: 'dynamic keys', authTypes: ['WPA2 PSK'], unicastCiphers: ['aes ccm'], groupCiphers: ['aes ccm'], wpaKey: '', wpa2Key: PLAN.wifiPassword, disabled: false, comment: '' })
      next = updateItem(next, 'ifaces', 'wlan1', { mode: 'ap bridge', band: '2GHz-B/G/N', channelWidth: '20MHz', frequency: '2437', ssid: PLAN.ssid, securityProfileId: 'sec-profile:1', disabled: false })
      return addPort(next, 'wlan1', version)
    }
    let next = addItem(config, 'wifiSecurities', { id: nextId(config, 'wifiSecurities', 'wifi-sec'), name: 'home-sec', authTypes: ['WPA2 PSK', 'WPA3 PSK'], passphrase: PLAN.wifiPassword, disabled: false, comment: '' })
    next = addItem(next, 'wifiChannels', { id: nextId(next, 'wifiChannels', 'wifi-ch'), name: 'ch-5ghz', frequency: '5180', band: '5ghz-ax', width: '20/40/80mhz', skipDfs: '', disabled: false, comment: '' })
    next = addItem(next, 'wifiDatapaths', { id: nextId(next, 'wifiDatapaths', 'wifi-dp'), name: 'dp-home', bridgeId: BRIDGE, vlanId: null, clientIsolation: false, disabled: false, comment: '' })
    next = addItem(next, 'wifiConfigurations', { id: nextId(next, 'wifiConfigurations', 'wifi-cfg'), name: 'cfg-home', mode: 'ap', ssid: PLAN.ssid, country: 'Ukraine', hideSsid: null, channelId: 'wifi-ch:1', securityId: 'wifi-sec:1', datapathId: 'wifi-dp:1', disabled: false, comment: '' })
    return updateItem(next, 'ifaces', 'wifi1', { configurationId: 'wifi-cfg:1', disabled: false })
  },
  vlan: (config, version) => {
    let next = config
    if (version === 'v6') {
      next = addItem(next, 'securityProfiles', { id: nextId(next, 'securityProfiles', 'sec-profile'), name: 'guest-wifi', mode: 'dynamic keys', authTypes: ['WPA2 PSK'], unicastCiphers: ['aes ccm'], groupCiphers: ['aes ccm'], wpaKey: '', wpa2Key: PLAN.guestPassword, disabled: false, comment: '' })
      next = addItem(next, 'ifaces', { id: nextId(next, 'ifaces', 'vap'), kind: 'wlan', name: 'wlan-guest', mac: '4E:5E:0C:AA:BB:06', masterId: 'wlan1', mode: 'ap bridge', band: '', channelWidth: '', frequency: '', ssid: PLAN.guestSsid, securityProfileId: 'sec-profile:2', hideSsid: false, vlanMode: 'no tag', vlanId: 1, defaultForward: true, disabled: false, comment: '' })
      next = addPort(next, 'vap:1', version, { pvid: PLAN.guestVlan })
    } else {
      next = addItem(next, 'wifiSecurities', { id: nextId(next, 'wifiSecurities', 'wifi-sec'), name: 'guest-sec', authTypes: ['WPA2 PSK', 'WPA3 PSK'], passphrase: PLAN.guestPassword, disabled: false, comment: '' })
      next = addItem(next, 'wifiDatapaths', { id: nextId(next, 'wifiDatapaths', 'wifi-dp'), name: 'dp-guest', bridgeId: BRIDGE, vlanId: PLAN.guestVlan, clientIsolation: true, disabled: false, comment: '' })
      next = addItem(next, 'wifiConfigurations', { id: nextId(next, 'wifiConfigurations', 'wifi-cfg'), name: 'cfg-guest', mode: 'ap', ssid: PLAN.guestSsid, country: null, hideSsid: null, channelId: null, securityId: 'wifi-sec:2', datapathId: 'wifi-dp:2', disabled: false, comment: '' })
      next = addItem(next, 'ifaces', { id: nextId(next, 'ifaces', 'vap'), kind: 'wifi', name: 'wifi-guest', mac: '4E:5E:0C:AA:BB:06', masterId: 'wifi1', radio: '5ghz', configurationId: 'wifi-cfg:2', mode: null, ssid: null, country: null, hideSsid: null, channelId: null, securityId: null, datapathId: null, disabled: false, comment: '' })
    }
    next = addItem(next, 'bridgeVlans', { id: nextId(next, 'bridgeVlans', 'bridge-vlan'), bridgeId: BRIDGE, vlanIds: String(PLAN.guestVlan), tagged: [BRIDGE, 'ether5'], untagged: version === 'v6' ? ['vap:1'] : [], disabled: false, comment: '' })
    next = addItem(next, 'ifaces', { id: nextId(next, 'ifaces', 'vlan'), kind: 'vlan', name: PLAN.guestVlanName, mac: BRIDGE_MAC, vlanId: PLAN.guestVlan, parentId: BRIDGE, disabled: false, comment: '' })
    next = addItem(next, 'addresses', { id: nextId(next, 'addresses', 'address'), address: PLAN.guestAddress, network: '192.168.20.0', ifaceId: 'vlan:1', disabled: false, comment: '' })
    next = applyDhcpSetup(next, { ifaceId: 'vlan:1', network: PLAN.guestNetwork, gateway: PLAN.guestGateway, pool: PLAN.guestPool, dns: PLAN.guestGateway, leaseTime: version === 'v6' ? '00:10:00' : '00:30:00' })
    next = addItem(next, 'filter', filterRule(next, { chain: 'forward', inIfaceId: 'vlan:1', outIfaceId: BRIDGE, action: 'drop' }))
    return updateItem(next, 'ifaces', BRIDGE, { vlanFiltering: true })
  },
  secure: secureStep,
  queue: queueStep,
  vpn: vpnStep,
  care: careStep,
}

/** Роутер сразу после квеста, если перед ним выполнены все предыдущие. */
export function stateAfter(quest: QuestId, version: RosVersion): RouterConfig {
  return steps[quest](stateBefore(quest, version), version)
}

/** Роутер, с которого квест начинается: предыдущие квесты уже выполнены. */
export function stateBefore(quest: QuestId, version: RosVersion): RouterConfig {
  let config = createInitialConfig()
  for (const info of QUESTS) {
    if (info.id === quest) break
    config = steps[info.id](config, version)
  }
  return quest === 'forward' ? addBaseFirewall(config) : config
}
