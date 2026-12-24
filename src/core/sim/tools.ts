import { ifaceById } from '@/core/router/edit'
import { addressKind, inCidr, parseIp, parseRanges } from '@/shared/net/ip'
import { HOST_IDS, HOSTS, MAC, PLAN, type HostId } from '@/shared/net/plan'
import { gatewayTrouble } from './hosts'
import { answerTo, routerToInternet, WAN } from './path'
import { runFilter, type Packet } from './rules'
import { findRoute, ipOf, isBridged, liveAddresses, type World } from './world'

/**
 * Что увидел бы админ в Ping, Traceroute, IP Scan и ARP. Считаем по тем же маршрутам и правилам,
 * что и проверочные пакеты: инструмент и схема сети не должны говорить разное.
 */

/** Устройство в одном проводе с роутером: до него он достаёт сам, без чужого шлюза. */
export interface Neighbour {
  ip: string
  mac: string
  /** Кто это из учебной сети; null - оборудование провайдера. */
  hostId: HostId | null
  ttl: number
  ms: number
}

const TTL: Record<HostId, number> = { laptop: 128, camera: 64, phone: 64, guest: 64 }

export function neighboursOn(world: World, ifaceId: string): Neighbour[] {
  const iface = ifaceById(world.config, ifaceId)
  if (!iface || iface.disabled || isBridged(world, ifaceId)) return []
  const hosts = HOST_IDS.map((id) => world.runtime.hosts[id])
    .filter((host) => host.problem === null && host.address !== null && host.serviceIfaceId === ifaceId)
    .map((host): Neighbour => ({ ip: host.address!, mac: HOSTS[host.id].mac, hostId: host.id, ttl: TTL[host.id], ms: HOSTS[host.id].link === 'wifi' ? 3 : 0 }))
  if (ifaceId !== WAN) return hosts
  return [...hosts, { ip: PLAN.ispGateway, mac: MAC.isp, hostId: null, ttl: 64, ms: 1 }, { ip: PLAN.ispDns, mac: '00:1B:54:C0:DE:35', hostId: null, ttl: 64, ms: 1 }]
}

/** Отвечает ли на ping адрес где-то в интернете. Из диапазонов для документации живы только адреса учебной сети. */
function farHost(ip: string): { ttl: number; ms: number } | null {
  if (ip === PLAN.siteAddress) return { ttl: 61, ms: 18 }
  if (ip === PLAN.publicDns) return { ttl: 117, ms: 12 }
  if (addressKind(ip) !== 'public' || ['203.0.113.0/24', '198.51.100.0/24', '192.0.2.0/24'].some((net) => inCidr(ip, net))) return null
  return { ttl: 55, ms: 24 }
}

export type PingStatus = '' | 'timeout' | 'host unreachable' | 'no route to host'

export interface PingReply {
  /** Кто ответил; у отказа - кто сообщил об отказе. */
  host: string
  ms: number | null
  ttl: number | null
  status: PingStatus
}

/** Доходит ли ping роутера до соседа и ответ обратно: output, само устройство, input. */
function neighbourAnswers(world: World, ifaceId: string, { ip, hostId }: Neighbour): boolean {
  const own = liveAddresses(world).find((item) => item.ifaceId === ifaceId && inCidr(ip, item.address))
  if (!own || !hostId) return own !== undefined
  const packet: Packet = { src: ipOf(own.address), dst: ip, protocol: 'icmp', srcPort: 0, dstPort: 0, inIfaceId: '', outIfaceId: ifaceId, state: 'new', natState: [] }
  if (!runFilter(world, 'output', packet).accepted || !runFilter(world, 'input', answerTo(packet)).accepted) return false
  const host = world.runtime.hosts[hostId]
  return inCidr(packet.src, `${host.address}/${host.prefix}`) || gatewayTrouble(world, hostId) === null
}

const crossesWan = (world: World, dst: string): boolean => routerToInternet(world, { dst, protocol: 'icmp', dstPort: 0, name: dst }).trouble === null

/** Один ping самого роутера. n - какой он по счёту: время чуть гуляет, а про мёртвого соседа роутер узнаёт не сразу. */
export function ping(world: World, dst: string, n = 0): PingReply {
  const answer = (ttl: number, ms: number): PingReply => ({ host: dst, ttl, ms: ms === 0 ? 0 : ms + [0, 1, 0, 2, 1][n % 5]!, status: '' })
  const refuse = (status: PingStatus, host = dst): PingReply => ({ host, ttl: null, ms: null, status })
  if (liveAddresses(world).some((item) => ipOf(item.address) === dst)) return answer(64, 0)

  const route = findRoute(world, dst)
  if (!route) return refuse('no route to host')
  const near = neighboursOn(world, route.ifaceId).find((item) => item.ip === (route.gateway || dst))
  // По ARP никто не отозвался: первые пакеты ждут впустую, потом роутер сам говорит «не достать».
  if (!near) {
    const own = liveAddresses(world).find((item) => item.ifaceId === route.ifaceId)
    return n % 4 === 3 && own ? refuse('host unreachable', ipOf(own.address)) : refuse('timeout')
  }
  if (route.gateway === '') {
    const alive = route.ifaceId === WAN ? crossesWan(world, dst) : neighbourAnswers(world, route.ifaceId, near)
    return alive ? answer(near.ttl, near.ms) : refuse('timeout')
  }
  const far = route.ifaceId === WAN ? farHost(dst) : null
  return far && crossesWan(world, dst) ? answer(far.ttl, far.ms) : refuse('timeout')
}

export interface TraceHop {
  /** Пусто - этот узел промолчал. */
  host: string
  ms: number | null
  status: string
}

const SILENT: TraceHop = { host: '', ms: null, status: 'timeout' }
/** Узлы между провайдером и сайтом. */
const MIDDLE: TraceHop[] = [
  { host: '198.51.100.1', ms: 9, status: '' },
  { host: '198.51.100.9', ms: 14, status: '' },
]

/** Дорога по шагам. Сам роутер в списке не стоит: первым отвечает его шлюз. */
export function trace(world: World, dst: string): TraceHop[] {
  const last = ping(world, dst)
  if (last.status === 'no route to host') return [{ ...SILENT, status: last.status }]
  const route = findRoute(world, dst)
  const direct = !route || route.gateway === ''
  if (last.status === '') {
    const end = { host: dst, ms: last.ms, status: '' }
    return direct ? [end] : [{ host: PLAN.ispGateway, ms: 1, status: '' }, ...MIDDLE, end]
  }
  // Провайдер пакеты берёт, но такого адреса дальше нет: видно, докуда дошло.
  const viaIsp = route?.gateway === PLAN.ispGateway && ping(world, PLAN.publicDns).status === '' && findRoute(world, PLAN.publicDns)?.gateway === PLAN.ispGateway
  if (viaIsp) return [{ host: PLAN.ispGateway, ms: 1, status: '' }, SILENT, SILENT, SILENT]
  return [SILENT, SILENT, SILENT]
}

/** «192.168.88.0/24» или «192.168.88.1-192.168.88.100»; null - написано с ошибкой. */
export function inRange(range: string, ip: string): boolean | null {
  if (range.includes('/')) return parseIp(range.split('/')[0]!) === null ? null : inCidr(ip, range)
  const value = parseIp(ip) ?? -1
  return parseRanges(range)?.some(({ from, to }) => from <= value && value <= to) ?? null
}

/** Кого найдёт IP Scan. Без диапазона он обходит только сеть, в которой стоит адрес роутера. */
export function scan(world: World, ifaceId: string, range = ''): Neighbour[] {
  const nets = liveAddresses(world).filter((item) => item.ifaceId === ifaceId)
  return neighboursOn(world, ifaceId)
    .filter(({ ip }) => (range === '' ? nets.some((item) => inCidr(ip, item.address)) : inRange(range, ip) === true))
    .sort((a, b) => parseIp(a.ip)! - parseIp(b.ip)!)
}

export interface ArpEntry {
  ip: string
  /** Пусто - спросили, а никто не отозвался. */
  mac: string
  ifaceId: string
}

/** Таблица ARP: с кем роутер разговаривал и у кого спрашивал MAC впустую. */
export function arpTable(world: World): ArpEntry[] {
  const { config, runtime } = world
  return liveAddresses(world).flatMap(({ address, ifaceId }) => {
    const near = neighboursOn(world, ifaceId).filter(({ ip }) => inCidr(ip, address) && (ip !== PLAN.ispDns || runtime.dnsServers.includes(ip)))
    const asked = config.routes.filter((route) => !route.disabled && inCidr(route.gateway, address)).map((route) => route.gateway)
    const own = liveAddresses(world).map((item) => ipOf(item.address))
    const lost = [...new Set(asked)].filter((ip) => !near.some((item) => item.ip === ip) && !own.includes(ip) && ip !== PLAN.ispDns)
    return [...near.map(({ ip, mac }) => ({ ip, mac, ifaceId })), ...lost.map((ip) => ({ ip, mac: '', ifaceId }))]
  })
}
