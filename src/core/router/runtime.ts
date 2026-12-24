import { formatIp, inCidr, networkOf, parseCidr, parseIp, parseRanges, subnetOf } from '@/shared/net/ip'
import { HOSTS, HOST_IDS, PLAN, type HostId } from '@/shared/net/plan'
import { ifaceById, isIfaceVisible, parseVlanIds, visibleIfaces } from './edit'
import type {
  BridgeIface,
  BridgePort,
  DhcpServer,
  Iface,
  IpAddress,
  RosVersion,
  RouterConfig,
  WifiChannel,
  WifiDatapath,
  WifiIface,
  WifiMode,
  WifiSecurity,
} from './types'

/**
 * Что роутер «видит» прямо сейчас: динамические адреса, маршруты, аренды, строки таблицы VLAN
 * и положение каждого устройства сети. Всё выводится из конфигурации, отдельно не хранится.
 */
export interface RouterRuntime {
  /** null, пока DHCP Client на ether1 не получил адрес от провайдера. */
  wan: { ifaceId: string; address: string; prefix: number; gateway: string; dns: string[]; defaultRoute: boolean } | null
  dhcpClientStatus: Record<string, DhcpClientStatus>
  /** Серверы имён, к которым пойдёт сам роутер: сначала вписанные руками, потом полученные от провайдера. */
  dnsServers: string[]
  dynamicDns: string[]
  addresses: RuntimeAddress[]
  routes: RuntimeRoute[]
  bridgePorts: RuntimeBridgePort[]
  bridgeVlans: RuntimeBridgeVlan[]
  leases: RuntimeLease[]
  hosts: Record<HostId, HostRuntime>
}

export type DhcpClientStatus = '' | 'searching...' | 'bound'

export interface RuntimeAddress extends IpAddress {
  dynamic: boolean
}

export interface RuntimeRoute {
  id: string
  dstAddress: string
  /** Как в колонке Gateway: адрес или имя интерфейса. */
  gateway: string
  distance: number
  /** v6: DAC, DAS, AS. v7: DAc, DAd, As. */
  flags: string
  active: boolean
  dynamic: boolean
  prefSource: string
  disabled: boolean
  comment: string
}

export interface RuntimeBridgePort extends BridgePort {
  dynamic: boolean
}

export interface RuntimeBridgeVlan {
  id: string
  bridgeId: string
  vlanIds: string
  dynamic: boolean
  disabled: boolean
  comment: string
  currentTagged: string[]
  currentUntagged: string[]
}

export interface RuntimeLease {
  id: string
  address: string
  mac: string
  serverId: string
  hostName: string
  status: 'bound' | 'waiting'
  dynamic: boolean
  disabled: boolean
  comment: string
}

export type HostProblem =
  /** Нет включённой точки доступа, к которой устройство могло бы подключиться. */
  | 'no-access-point'
  | 'port-disabled'
  | 'bridge-disabled'
  /** Frame Types на порту не пускает такие кадры. */
  | 'frames-rejected'
  /** Порт шлёт кадры с меткой, но не вписан в Tagged. */
  | 'port-not-tagged'
  /** Порт вписан в Tagged для VLAN своего же PVID: ответы уходят с меткой, и обычное устройство их не понимает. */
  | 'replies-tagged'
  /** Frame Types на самом мосту: к процессору роутера он пускает только кадры с меткой. */
  | 'bridge-rejects'
  /** Сам мост не вписан в Tagged: до процессора роутера кадры VLAN не доходят. */
  | 'bridge-not-tagged'
  | 'no-vlan-interface'
  | 'service-disabled'
  /** У роутера нет IP на интерфейсе, который смотрит на устройство. */
  | 'no-address'
  | 'no-dhcp-server'
  | 'pool-empty'

export interface HostRuntime {
  id: HostId
  /** Интерфейс роутера, в который воткнуто устройство или к которому оно подключилось по Wi-Fi. */
  portId: string | null
  /** Номер VLAN, в котором оказалось устройство; null - мост метки не разбирает. */
  vlan: number | null
  /** Интерфейс роутера с IP-адресом, который устройство видит как «роутер». */
  serviceIfaceId: string | null
  address: string | null
  prefix: number
  gateway: string
  dns: string[]
  source: 'dhcp' | 'static-lease' | 'apipa' | 'none'
  /** Wi-Fi без пароля. */
  openWifi: boolean
  /** Первая причина, по которой устройство не получило рабочий адрес. */
  problem: HostProblem | null
}

const APIPA: Record<HostId, string> = {
  laptop: '169.254.17.34',
  camera: '169.254.90.12',
  phone: '169.254.201.7',
  guest: '169.254.63.118',
}

export interface EffectiveWifi {
  mode: WifiMode
  ssid: string
  country: string
  hideSsid: boolean
  channel: WifiChannel | null
  security: WifiSecurity | null
  datapath: WifiDatapath | null
}

/** Настройки wifi-интерфейса v7: своё значение важнее профиля Configuration. */
export function effectiveWifi(config: RouterConfig, iface: WifiIface): EffectiveWifi {
  const profile = config.wifiConfigurations.find((item) => item.id === iface.configurationId && !item.disabled)
  const pick = <T,>(items: (T & { id: string; disabled: boolean })[], id: string | null | undefined): T | null =>
    items.find((item) => item.id === id && !item.disabled) ?? null
  return {
    mode: iface.mode ?? profile?.mode ?? 'ap',
    ssid: iface.ssid ?? profile?.ssid ?? '',
    country: iface.country ?? profile?.country ?? '',
    hideSsid: iface.hideSsid ?? profile?.hideSsid ?? false,
    channel: pick<WifiChannel>(config.wifiChannels, iface.channelId ?? profile?.channelId),
    security: pick<WifiSecurity>(config.wifiSecurities, iface.securityId ?? profile?.securityId),
    datapath: pick<WifiDatapath>(config.wifiDatapaths, iface.datapathId ?? profile?.datapathId),
  }
}

interface AccessPoint {
  ifaceId: string
  virtual: boolean
  /** Метка, которую ставит сам драйвер Wi-Fi: VLAN Mode = use tag в v6 или VLAN ID в Datapath v7. */
  tag: number | null
  open: boolean
}

function accessPoints(config: RouterConfig, version: RosVersion): AccessPoint[] {
  const points: AccessPoint[] = []
  for (const iface of visibleIfaces(config, version)) {
    if (iface.kind !== 'wlan' && iface.kind !== 'wifi') continue
    const master = iface.masterId === null ? iface : ifaceById(config, iface.masterId)
    if (iface.disabled || !master || master.disabled) continue
    if (iface.kind === 'wlan') {
      const profile = config.securityProfiles.find((item) => item.id === iface.securityProfileId)
      if (iface.mode !== 'ap bridge' || iface.ssid === '') continue
      const open = !profile || profile.mode === 'none' || profile.authTypes.length === 0
      points.push({ ifaceId: iface.id, virtual: iface.masterId !== null, tag: iface.vlanMode === 'no tag' ? null : iface.vlanId, open })
    } else {
      const wifi = effectiveWifi(config, iface)
      if (wifi.mode !== 'ap' || wifi.ssid === '') continue
      // Пароль без отмеченных типов - это не открытая сеть: точка сама включает WPA2 PSK.
      const open = !wifi.security || (wifi.security.authTypes.length === 0 && wifi.security.passphrase === '')
      points.push({ ifaceId: iface.id, virtual: iface.masterId !== null, tag: wifi.datapath?.vlanId ?? null, open })
    }
  }
  return points
}

/** Порты моста вместе с теми, что v7 добавляет сам по полю Bridge из Datapath. */
function allBridgePorts(config: RouterConfig, version: RosVersion): RuntimeBridgePort[] {
  const manual = config.bridgePorts
    .filter((port) => {
      const iface = ifaceById(config, port.ifaceId)
      return iface !== undefined && isIfaceVisible(iface, version)
    })
    .map((port) => ({ ...port, dynamic: false }))
  if (version === 'v6') return manual
  const dynamic = config.ifaces.flatMap((iface): RuntimeBridgePort[] => {
    if (iface.kind !== 'wifi' || iface.disabled || manual.some((port) => port.ifaceId === iface.id)) return []
    const bridgeId = effectiveWifi(config, iface).datapath?.bridgeId
    if (!bridgeId) return []
    return [
      {
        id: `dynamic-port:${iface.id}`,
        ifaceId: iface.id,
        bridgeId,
        pvid: 1,
        frameTypes: 'admit all',
        ingressFiltering: true,
        disabled: false,
        comment: '',
        dynamic: true,
      },
    ]
  })
  return [...manual, ...dynamic]
}

function wifiTag(config: RouterConfig, version: RosVersion, ifaceId: string): number | null {
  const iface = ifaceById(config, ifaceId)
  return version === 'v7' && iface?.kind === 'wifi' ? (effectiveWifi(config, iface).datapath?.vlanId ?? null) : null
}

function isTaggedMember(config: RouterConfig, version: RosVersion, bridgeId: string, memberId: string, vlan: number): boolean {
  // Новый драйвер v7 вписывает свой порт в Tagged сам, строкой с флагом D.
  if (wifiTag(config, version, memberId) === vlan) return true
  return config.bridgeVlans.some(
    (row) => !row.disabled && row.bridgeId === bridgeId && row.tagged.includes(memberId) && (parseVlanIds(row.vlanIds) ?? []).includes(vlan),
  )
}

function bridgeVlanTable(config: RouterConfig, version: RosVersion, ports: RuntimeBridgePort[]): RuntimeBridgeVlan[] {
  const visible = (id: string) => {
    const iface = ifaceById(config, id)
    return iface !== undefined && isIfaceVisible(iface, version) && !iface.disabled
  }
  const untaggedByPvid = (bridgeId: string, vlan: number): string[] => {
    const bridge = ifaceById(config, bridgeId)
    if (bridge?.kind !== 'bridge' || !bridge.vlanFiltering) return []
    const own = bridge.pvid === vlan && bridge.frameTypes !== 'admit only VLAN tagged' ? [bridge.id] : []
    // Кто вписан в Tagged руками, того PVID в Untagged уже не добавит.
    const tagged = (id: string) => isTaggedMember(config, version, bridgeId, id, vlan)
    const members = ports.filter((port) => port.bridgeId === bridgeId && port.pvid === vlan && !port.disabled && port.frameTypes !== 'admit only VLAN tagged' && !tagged(port.ifaceId))
    return [...own, ...members.map((port) => port.ifaceId).filter(visible)]
  }
  const rows: RuntimeBridgeVlan[] = config.bridgeVlans.map((row) => {
    const ids = parseVlanIds(row.vlanIds) ?? []
    const live = !row.disabled
    const untagged = new Set([...row.untagged.filter(visible), ...ids.flatMap((id) => untaggedByPvid(row.bridgeId, id))])
    return {
      id: row.id,
      bridgeId: row.bridgeId,
      vlanIds: row.vlanIds,
      dynamic: false,
      disabled: row.disabled,
      comment: row.comment,
      currentTagged: live ? row.tagged.filter(visible) : [],
      currentUntagged: live ? [...untagged] : [],
    }
  })
  for (const bridge of config.ifaces) {
    if (bridge.kind !== 'bridge' || !bridge.vlanFiltering) continue
    const covered = new Set(config.bridgeVlans.filter((row) => row.bridgeId === bridge.id && !row.disabled).flatMap((row) => parseVlanIds(row.vlanIds) ?? []))
    const members = ports.filter((port) => port.bridgeId === bridge.id && !port.disabled)
    const pvids = [...new Set([bridge.pvid, ...members.map((port) => port.pvid)])].filter((vlan) => !covered.has(vlan)).sort((a, b) => a - b)
    for (const vlan of pvids) {
      const currentUntagged = untaggedByPvid(bridge.id, vlan)
      if (currentUntagged.length === 0) continue
      rows.push({ id: `dynamic-vlan:${bridge.id}:pvid:${vlan}`, bridgeId: bridge.id, vlanIds: String(vlan), dynamic: true, disabled: false, comment: version === 'v7' ? 'added by pvid' : '', currentTagged: [], currentUntagged })
    }
    for (const port of members) {
      const tag = wifiTag(config, version, port.ifaceId)
      if (tag === null || !visible(port.ifaceId)) continue
      rows.push({ id: `dynamic-vlan:${bridge.id}:${port.ifaceId}`, bridgeId: bridge.id, vlanIds: String(tag), dynamic: true, disabled: false, comment: 'added by wifi', currentTagged: [port.ifaceId], currentUntagged: [] })
    }
  }
  return rows
}

interface Place {
  vlan: number | null
  serviceIfaceId: string | null
  problem: HostProblem | null
}

/** Куда внутри роутера попадает кадр, пришедший на порт portId (tag - метка, с которой он пришёл). */
function locate(config: RouterConfig, version: RosVersion, ports: RuntimeBridgePort[], portId: string, tag: number | null): Place {
  const vlanOn = (parentId: string, vlan: number) => config.ifaces.find((iface) => iface.kind === 'vlan' && iface.parentId === parentId && iface.vlanId === vlan)
  const onVlan = (parentId: string, vlan: number): Place => {
    const iface = vlanOn(parentId, vlan)
    if (!iface) return { vlan, serviceIfaceId: null, problem: 'no-vlan-interface' }
    return { vlan, serviceIfaceId: iface.id, problem: iface.disabled ? 'service-disabled' : null }
  }
  const port = ports.find((item) => item.ifaceId === portId && !item.disabled)
  // Порт не в мосту: роутер слышит устройство прямо на нём.
  if (!port) return tag === null ? { vlan: null, serviceIfaceId: portId, problem: null } : onVlan(portId, tag)

  const bridge = ifaceById(config, port.bridgeId) as BridgeIface | undefined
  if (!bridge || bridge.disabled) return { vlan: null, serviceIfaceId: null, problem: 'bridge-disabled' }
  if (!bridge.vlanFiltering) return tag === null ? { vlan: null, serviceIfaceId: bridge.id, problem: null } : onVlan(bridge.id, tag)

  const vlan = tag ?? port.pvid
  const rejected = tag === null ? port.frameTypes === 'admit only VLAN tagged' : port.frameTypes === 'admit only untagged and priority tagged'
  if (rejected) return { vlan, serviceIfaceId: null, problem: 'frames-rejected' }
  if (tag !== null && !isTaggedMember(config, version, bridge.id, portId, tag)) return { vlan, serviceIfaceId: null, problem: 'port-not-tagged' }
  if (tag === null && isTaggedMember(config, version, bridge.id, portId, vlan)) return { vlan, serviceIfaceId: null, problem: 'replies-tagged' }
  if (vlan === bridge.pvid) return { vlan, serviceIfaceId: bridge.id, problem: bridge.frameTypes === 'admit only VLAN tagged' ? 'bridge-rejects' : null }
  const place = onVlan(bridge.id, vlan)
  if (place.problem === null && !isTaggedMember(config, version, bridge.id, bridge.id, vlan)) return { ...place, problem: 'bridge-not-tagged' }
  return place
}

function takeFromPool(ranges: string, busy: Set<number>): number | null {
  const parsed = parseRanges(ranges)
  if (!parsed) return null
  // RouterOS раздаёт пул с конца, поэтому первый клиент обычно получает .254.
  for (const range of [...parsed].reverse()) {
    for (let ip = range.to; ip >= range.from; ip--) if (!busy.has(ip)) return ip
  }
  return null
}

export function buildRuntime(config: RouterConfig, version: RosVersion): RouterRuntime {
  const bridgePorts = allBridgePorts(config, version)
  const isSlave = (ifaceId: string) => bridgePorts.some((port) => port.ifaceId === ifaceId && !port.disabled)

  // Провайдер воткнут в ether1.
  const dhcpClientStatus: Record<string, DhcpClientStatus> = {}
  let wan: RouterRuntime['wan'] = null
  let peerDns = false
  for (const client of config.dhcpClients) {
    const iface = ifaceById(config, client.ifaceId)
    const bound = iface?.id === 'ether1' && !iface.disabled && !isSlave(iface.id)
    dhcpClientStatus[client.id] = client.disabled ? '' : bound ? 'bound' : 'searching...'
    if (client.disabled || !bound || wan) continue
    peerDns = client.usePeerDns
    wan = { ifaceId: 'ether1', address: PLAN.wanAddress, prefix: PLAN.wanPrefix, gateway: PLAN.ispGateway, dns: [PLAN.ispDns], defaultRoute: client.addDefaultRoute !== 'no' }
  }
  const dynamicDns = wan && peerDns ? wan.dns : []

  const addresses: RuntimeAddress[] = config.addresses.map((item) => ({ ...item, dynamic: false }))
  if (wan) {
    addresses.push({
      id: 'dynamic-address:wan',
      address: `${wan.address}/${wan.prefix}`,
      network: formatIp(subnetOf(parseIp(wan.address) ?? 0, wan.prefix).network),
      ifaceId: wan.ifaceId,
      disabled: false,
      comment: '',
      dynamic: true,
    })
  }

  const live = (item: RuntimeAddress) => {
    const iface = ifaceById(config, item.ifaceId)
    return !item.disabled && iface !== undefined && !iface.disabled && isIfaceVisible(iface, version)
  }
  const letter = version === 'v6' ? { connect: 'C', static: 'S', dhcp: 'S' } : { connect: 'c', static: 's', dhcp: 'd' }
  const routes: RuntimeRoute[] = []
  if (wan?.defaultRoute) {
    routes.push({ id: 'dynamic-route:default', dstAddress: '0.0.0.0/0', gateway: wan.gateway, distance: 1, flags: `DA${letter.dhcp}`, active: true, dynamic: true, prefSource: '', disabled: false, comment: '' })
  }
  for (const item of addresses.filter(live)) {
    routes.push({
      id: `dynamic-route:${item.id}`,
      dstAddress: networkOf(item.address) ?? item.address,
      gateway: ifaceById(config, item.ifaceId)?.name ?? 'unknown',
      distance: 0,
      flags: `DA${letter.connect}`,
      active: true,
      dynamic: true,
      prefSource: item.address.split('/')[0] ?? '',
      disabled: false,
      comment: '',
    })
  }
  // Из нескольких маршрутов в одну сеть работает тот, у которого Distance меньше. Остальные записаны и ждут.
  const reaches = (gateway: string) => addresses.some((item) => live(item) && inCidr(gateway, item.address))
  const rivals = [...routes, ...config.routes.filter((route) => !route.disabled && reaches(route.gateway))]
  for (const route of config.routes) {
    const reachable = reaches(route.gateway)
    const beaten = rivals.some((other) => other.dstAddress === route.dstAddress && other.distance < route.distance)
    const active = !route.disabled && reachable && !beaten
    const flags = route.disabled ? `X${letter.static}` : active ? `A${letter.static}` : reachable || version === 'v6' ? letter.static : `I${letter.static}`
    routes.push({ id: route.id, dstAddress: route.dstAddress, gateway: route.gateway, distance: route.distance, flags, active, dynamic: false, prefSource: '', disabled: route.disabled, comment: route.comment })
  }

  // Устройства сети: кто куда воткнут, в каком VLAN и какой адрес получил.
  const points = accessPoints(config, version)
  const mainPoint = points.find((point) => !point.virtual)
  const guestPoint = points.find((point) => point.virtual)
  const plugged: Record<HostId, { portId: string; tag: number | null; open: boolean } | null> = {
    laptop: { portId: 'ether2', tag: null, open: false },
    camera: { portId: 'ether3', tag: null, open: false },
    phone: mainPoint ? { portId: mainPoint.ifaceId, tag: mainPoint.tag, open: mainPoint.open } : null,
    guest: guestPoint ? { portId: guestPoint.ifaceId, tag: guestPoint.tag, open: guestPoint.open } : null,
  }

  const busy = new Set<number>()
  for (const item of addresses) busy.add(parseCidr(item.address)?.ip ?? -1)
  for (const lease of config.leases) if (!lease.disabled) busy.add(parseIp(lease.address) ?? -1)

  const leases: RuntimeLease[] = []
  const hosts = {} as Record<HostId, HostRuntime>
  const serverFor = (ifaceId: string): DhcpServer | undefined => config.dhcpServers.find((server) => !server.disabled && server.ifaceId === ifaceId)

  for (const id of HOST_IDS) {
    const host = HOSTS[id]
    const plug = plugged[id]
    const empty: HostRuntime = { id, portId: null, vlan: null, serviceIfaceId: null, address: null, prefix: 16, gateway: '', dns: [], source: 'none', openWifi: false, problem: 'no-access-point' }
    if (!plug) {
      hosts[id] = empty
      continue
    }
    if (ifaceById(config, plug.portId)?.disabled) {
      hosts[id] = { ...empty, portId: plug.portId, problem: 'port-disabled' }
      continue
    }
    const place = locate(config, version, bridgePorts, plug.portId, plug.tag)
    const apipa: HostRuntime = { ...empty, portId: plug.portId, vlan: place.vlan, serviceIfaceId: place.serviceIfaceId, address: APIPA[id], source: 'apipa', openWifi: plug.open, problem: place.problem }
    if (place.problem !== null || place.serviceIfaceId === null) {
      hosts[id] = apipa
      continue
    }
    const own = addresses.find((item) => live(item) && !item.dynamic && item.ifaceId === place.serviceIfaceId)
    const server = serverFor(place.serviceIfaceId)
    if (!own || !server) {
      hosts[id] = { ...apipa, problem: own ? 'no-dhcp-server' : 'no-address' }
      continue
    }
    const reserved = config.leases.find((lease) => !lease.disabled && lease.mac.toUpperCase() === host.mac && (lease.serverId === 'all' || lease.serverId === server.id))
    const pool = config.pools.find((item) => item.id === server.poolId)
    const picked = reserved ? parseIp(reserved.address) : pool ? takeFromPool(pool.ranges, busy) : null
    if (picked === null) {
      hosts[id] = { ...apipa, problem: 'pool-empty' }
      continue
    }
    busy.add(picked)
    const address = formatIp(picked)
    const network = config.dhcpNetworks.find((item) => !item.disabled && inCidr(address, item.address))
    const listed = (network?.dnsServers ?? '').split(',').map((part) => part.trim()).filter(Boolean)
    hosts[id] = {
      ...apipa,
      address,
      prefix: parseCidr(network?.address ?? own.address)?.prefix ?? 24,
      gateway: network?.gateway ?? '',
      dns: listed.length > 0 ? listed : [...config.dns.servers, ...dynamicDns],
      source: reserved ? 'static-lease' : 'dhcp',
      problem: null,
    }
    if (!reserved) {
      leases.push({ id: `dynamic-lease:${id}`, address, mac: host.mac, serverId: server.id, hostName: host.hostName, status: 'bound', dynamic: true, disabled: false, comment: '' })
    }
  }
  const fixed = config.leases.map((lease): RuntimeLease => {
    const id = HOST_IDS.find((hostId) => HOSTS[hostId].mac === lease.mac.toUpperCase())
    const bound = id !== undefined && hosts[id].source === 'static-lease'
    return { ...lease, hostName: id && bound ? HOSTS[id].hostName : '', status: bound ? 'bound' : 'waiting', dynamic: false }
  })

  return {
    wan,
    dhcpClientStatus,
    dnsServers: [...config.dns.servers, ...dynamicDns],
    dynamicDns,
    addresses,
    routes,
    bridgePorts,
    bridgeVlans: bridgeVlanTable(config, version, bridgePorts),
    leases: [...fixed, ...leases],
    hosts,
  }
}

/** Флаги в первой колонке списка интерфейсов: X, D, R, S. */
export function ifaceFlags(config: RouterConfig, runtime: RouterRuntime, iface: Iface): string {
  const slave = runtime.bridgePorts.some((port) => port.ifaceId === iface.id && !port.disabled) ? 'S' : ''
  if (iface.disabled) return `X${slave}`
  const parent = iface.kind === 'vlan' ? ifaceById(config, iface.parentId) : undefined
  const running =
    iface.kind === 'ether'
      ? iface.linkUp
      : iface.kind === 'bridge' || iface.kind === 'wireguard'
        ? true
        : iface.kind === 'vlan'
          ? parent !== undefined && !parent.disabled && (parent.kind !== 'ether' || parent.linkUp)
          : HOST_IDS.some((id) => runtime.hosts[id].portId === iface.id)
  return `${running ? 'R' : ''}${slave}`
}

const cache = new WeakMap<RouterConfig, Partial<Record<RosVersion, RouterRuntime>>>()

/** buildRuntime с памятью: пока конфигурация та же, возвращает тот же объект. */
export function runtimeOf(config: RouterConfig, version: RosVersion): RouterRuntime {
  const known = cache.get(config) ?? {}
  const runtime = known[version] ?? buildRuntime(config, version)
  cache.set(config, { ...known, [version]: runtime })
  return runtime
}
