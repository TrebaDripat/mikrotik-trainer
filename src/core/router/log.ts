import { inCidr } from '@/shared/net/ip'
import { HOST_IDS, HOSTS } from '@/shared/net/plan'
import { ifaceName } from './edit'
import { runtimeOf } from './runtime'
import type { CollectionKey, Item, RosVersion, RouterConfig } from './types'

/**
 * Журнал роутера. Хранить его незачем: всё, что в нём должно быть, видно по настройкам и по истории правок.
 * Утро всегда одинаковое: роутер включили, порты поднялись, адреса раздались, админ вошёл и начал менять настройки.
 */
export interface LogEntry {
  id: string
  time: string
  topics: string
  message: string
  /** Такие строки WinBox красит красным. */
  bad: boolean
}

type Event = Pick<LogEntry, 'topics' | 'message'> & { bad?: boolean }

const BOOT = 8 * 3600 + 41 * 60 + 7
const LOGIN = 9 * 3600 + 2 * 60 + 40
const FIRST_EDIT = LOGIN + 45
/** Одна правка мышкой занимает примерно столько. */
const EDIT = 38

const NOUN: Partial<Record<keyof RouterConfig, string>> = {
  ifaces: 'device',
  bridgePorts: 'bridge port',
  bridgeVlans: 'bridge vlan',
  addresses: 'address',
  dhcpClients: 'dhcp client',
  dns: 'dns',
  pools: 'pool',
  dhcpServers: 'dhcp server',
  dhcpNetworks: 'dhcp network',
  leases: 'dhcp lease',
  nat: 'nat rule',
  filter: 'filter rule',
  routes: 'route',
  securityProfiles: 'security profile',
  wifiConfigurations: 'wifi configuration',
  wifiSecurities: 'wifi security',
  wifiChannels: 'wifi channel',
  wifiDatapaths: 'wifi datapath',
  users: 'user',
  services: 'ip service',
  ifaceLists: 'interface list',
  ifaceListMembers: 'interface list member',
  queues: 'simple queue',
  wireguardPeers: 'wireguard peer',
  pppSecrets: 'ppp secret',
  l2tpServer: 'l2tp server',
  ntp: 'ntp client',
  clock: 'clock',
}

const adminOf = ({ users }: RouterConfig): string => (users.find((user) => !user.disabled && user.group === 'full') ?? users[0])?.name ?? 'admin'

/** Что поменялось в одном списке: added, removed, changed или moved. */
function listVerbs(before: Item[], after: Item[]): string[] {
  const old = new Map(before.map((item) => [item.id, item]))
  const added = after.filter((item) => !old.has(item.id)).map(() => 'added')
  const removed = before.filter((item) => !after.some(({ id }) => id === item.id)).map(() => 'removed')
  const changed = after.filter((item) => old.has(item.id) && JSON.stringify(old.get(item.id)) !== JSON.stringify(item)).map(() => 'changed')
  const verbs = [...added, ...removed, ...changed]
  const moved = verbs.length === 0 && before.some((item, index) => item.id !== after[index]?.id)
  return moved ? ['moved'] : verbs
}

/** Правки человека: сравниваем две соседние записи истории. */
function edits(before: RouterConfig, after: RouterConfig): Event[] {
  const admin = adminOf(before)
  return (Object.keys(NOUN) as (keyof RouterConfig)[])
    .filter((key) => before[key] !== after[key])
    .flatMap((key) => {
      const verbs = Array.isArray(after[key]) ? listVerbs(before[key as CollectionKey], after[key as CollectionKey]) : JSON.stringify(before[key]) === JSON.stringify(after[key]) ? [] : ['changed']
      return verbs.map((verb) => ({ topics: 'system,info', message: `${NOUN[key]} ${verb} by ${admin}` }))
    })
}

/** Что после этого случилось само: поднялись порты, пришли адреса. before - null, роутер только что включили. */
function events(before: RouterConfig | null, after: RouterConfig, version: RosVersion): Event[] {
  const [old, now] = [before && runtimeOf(before, version), runtimeOf(after, version)]
  const isUp = (config: RouterConfig | null, id: string) => config?.ifaces.some((iface) => iface.id === id && iface.kind === 'ether' && iface.linkUp && !iface.disabled) ?? false
  const links = after.ifaces.flatMap(({ id, name }): Event[] => {
    if (isUp(before, id) === isUp(after, id)) return []
    return [{ topics: 'interface,info', message: isUp(after, id) ? `${name} link up (speed ${version === 'v6' ? '1000M' : '1G'}, full duplex)` : `${name} link down` }]
  })
  const wan: Event[] = []
  if (now.wan && old?.wan?.address !== now.wan.address) wan.push({ topics: 'dhcp,info', message: `dhcp-client on ${ifaceName(after, now.wan.ifaceId)} got IP address ${now.wan.address}` })
  if (!now.wan && old?.wan) wan.push({ topics: 'dhcp,info', message: `dhcp-client on ${ifaceName(after, old.wan.ifaceId)} lost IP address ${old.wan.address}` })
  const leases = HOST_IDS.flatMap((id): Event[] => {
    const host = now.hosts[id]
    const past = old?.hosts[id]
    const server = after.dhcpServers.find((item) => !item.disabled && item.ifaceId === host.serviceIfaceId)
    if (!server || (past?.address === host.address && past.problem === host.problem)) return []
    if (host.problem === 'pool-empty') {
      const pool = after.pools.find((item) => item.id === server.poolId)
      return pool ? [{ topics: 'dhcp,error', message: `${server.name} failed to give out IP address: pool <${pool.name}> is empty`, bad: true }] : []
    }
    if (host.source !== 'dhcp' && host.source !== 'static-lease') return []
    // Учебная раздача могла пересчитать номера, но живое устройство держится за свой адрес: новой аренды тут не было.
    if (past?.source === 'dhcp' && host.source === 'dhcp' && before?.pools === after.pools) return []
    const { mac, hostName } = HOSTS[id]
    return [{ topics: 'dhcp,info', message: `${server.name} assigned ${host.address} ${version === 'v6' ? `to ${mac}` : `for ${mac} ${hostName}`}` }]
  })
  return [...links, ...wan, ...leases]
}

/** Вход админа: по IP, если он есть, иначе по MAC-адресу. Из выключенного порта не войти, тогда админ заходит с телефона. */
function login(config: RouterConfig, version: RosVersion): Event {
  const { addresses, hosts } = runtimeOf(config, version)
  const seat = hosts[hosts.laptop.problem === 'port-disabled' ? 'phone' : 'laptop']
  const address = seat.address ?? ''
  const near = seat.source !== 'apipa' && addresses.some((item) => !item.disabled && inCidr(address, item.address))
  return { topics: 'system,info,account', message: `user ${adminOf(config)} logged in from ${near ? address : HOSTS[seat.id].mac} via winbox` }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const two = (n: number) => String(n).padStart(2, '0')

/** history - настройки от включения до сейчас: past из хранилища и текущие. */
export function routerLog(history: RouterConfig[], version: RosVersion, day: Date): LogEntry[] {
  const [first] = history
  if (!first) return []
  const date = `${MONTHS[day.getMonth()]}/${two(day.getDate())}/${day.getFullYear()}`
  const timed: { at: number; event: Event }[] = [{ at: BOOT, event: { topics: 'system,info', message: 'router rebooted' } }]
  events(null, first, version).forEach((event, index) => timed.push({ at: BOOT + 4 + index * 2, event }))
  timed.push({ at: LOGIN, event: login(first, version) })
  history.slice(1).forEach((config, index) => {
    const at = FIRST_EDIT + index * EDIT
    const before = history[index]!
    for (const event of edits(before, config)) timed.push({ at, event })
    for (const event of events(before, config, version)) timed.push({ at: at + 2, event })
  })
  return timed.map(({ at, event }, index) => ({ id: `log:${index}`, bad: false, ...event, time: `${date} ${two(Math.floor(at / 3600))}:${two(Math.floor(at / 60) % 60)}:${two(at % 60)}` }))
}
