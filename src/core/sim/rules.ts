import { ifaceById, isIfaceVisible } from '@/core/router/edit'
import type { ConnectionState, FilterRule, NatRule } from '@/core/router/types'
import { inCidr, parseCidr, parseIp, parseRanges } from '@/shared/net/ip'
import { isBridged, type World } from './world'

/** Пакет, каким его видит правило в момент проверки: после dst-nat здесь уже внутренний адрес и порт. */
export interface Packet {
  src: string
  dst: string
  protocol: 'tcp' | 'udp' | 'icmp' | 'ipsec-esp'
  srcPort: number
  dstPort: number
  /** Через что вошёл; пусто - пакет создал сам роутер. */
  inIfaceId: string
  /** Через что выйдет; пусто - пакет адресован самому роутеру или дорога ещё не выбрана. */
  outIfaceId: string
  state: ConnectionState
  natState: ('srcnat' | 'dstnat')[]
  /** Приехал внутри IPsec, и роутер его уже расшифровал. */
  ipsec?: boolean
}

export type Chain = 'input' | 'forward' | 'output' | 'srcnat' | 'dstnat'

export type RuleField = 'chain' | 'inIfaceId' | 'outIfaceId' | 'protocol' | 'dstPort' | 'srcPort' | 'dstAddress' | 'srcAddress' | 'connectionState' | 'connectionNatState' | 'ipsecPolicy'

export type AnyRule = FilterRule | NatRule

/** «192.168.88.0/24», «192.168.88.50» или «192.168.88.10-192.168.88.20». */
function addressHit(text: string, ip: string): boolean | null {
  if (text.includes('-')) {
    const value = parseIp(ip) ?? -1
    return parseRanges(text)?.some((range) => range.from <= value && value <= range.to) ?? null
  }
  return parseCidr(text) ? inCidr(ip, text) : null
}

/** «80», «80,443» или «8000-8100». */
export function portHit(text: string, port: number): boolean | null {
  let hit = false
  for (const piece of text.split(',')) {
    const [from = '', to = from, extra] = piece.split('-').map((part) => part.trim())
    if (extra !== undefined || !/^\d+$/.test(from) || !/^\d+$/.test(to)) return null
    if (Number(from) <= port && port <= Number(to)) hit = true
  }
  return hit
}

/** Правило на порту внутри моста или на удалённом интерфейсе RouterOS красит красным: оно не срабатывает никогда. */
function ifaceHit(world: World, wanted: string, actual: string): boolean | null {
  const iface = ifaceById(world.config, wanted)
  if (!iface || !isIfaceVisible(iface, world.version) || isBridged(world, wanted)) return null
  return wanted === actual
}

/** «in ipsec», «in none» ... Наружу внутри IPsec здесь ничего не уходит: туннели до других офисов в тренажёре не строят. */
function ipsecHit(policy: string, packet: Packet): boolean {
  const [direction, wanted] = policy.split(' ')
  return (direction === 'in' && packet.ipsec === true) === (wanted === 'ipsec')
}

/** Какие поля правила не подошли пакету. Пустой список - правило подходит. Выключено ли оно, здесь не смотрим. */
export function misses(rule: AnyRule, chain: Chain, packet: Packet, world: World): RuleField[] {
  const wrong: RuleField[] = rule.chain === chain ? [] : ['chain']
  // null - такое значение не совпадёт никогда, и «!» перед ним не поможет.
  const check = (field: RuleField, hit: boolean | null) => {
    if (hit === null || hit === rule.not.includes(field)) wrong.push(field)
  }
  if (rule.inIfaceId) check('inIfaceId', ifaceHit(world, rule.inIfaceId, packet.inIfaceId))
  if (rule.outIfaceId) check('outIfaceId', ifaceHit(world, rule.outIfaceId, packet.outIfaceId))
  if (rule.protocol) check('protocol', rule.protocol === packet.protocol)
  if (rule.dstPort) check('dstPort', portHit(rule.dstPort, packet.dstPort))
  if (rule.srcPort) check('srcPort', portHit(rule.srcPort, packet.srcPort))
  if (rule.dstAddress) check('dstAddress', addressHit(rule.dstAddress, packet.dst))
  if (rule.srcAddress) check('srcAddress', addressHit(rule.srcAddress, packet.src))
  if ('connectionState' in rule) {
    if (rule.connectionState.length > 0) check('connectionState', rule.connectionState.includes(packet.state))
    if (rule.connectionNatState.length > 0) check('connectionNatState', rule.connectionNatState.some((state) => packet.natState.includes(state)))
    if (rule.ipsecPolicy) check('ipsecPolicy', ipsecHit(rule.ipsecPolicy, packet))
  }
  return wrong
}

/** Первое включённое правило NAT, которое подошло. Дальше по списку роутер не смотрит. */
export function findNat(world: World, chain: 'srcnat' | 'dstnat', packet: Packet): NatRule | null {
  return world.config.nat.find((rule) => !rule.disabled && misses(rule, chain, packet, world).length === 0) ?? null
}

export interface Verdict {
  accepted: boolean
  /** Правило, которое решило судьбу пакета; null - ни одно не подошло, и сработало умолчание accept. */
  rule: FilterRule | null
}

/** Проход пакета по Filter Rules сверху вниз. */
export function runFilter(world: World, chain: 'input' | 'forward' | 'output', packet: Packet): Verdict {
  for (const rule of world.config.filter) {
    if (rule.disabled || misses(rule, chain, packet, world).length > 0) continue
    if (rule.action === 'accept') return { accepted: true, rule }
    if (rule.action === 'drop' || rule.action === 'reject') return { accepted: false, rule }
    // log только пишет в журнал, fasttrack connection только помечает соединение: пакет идёт к следующему правилу.
  }
  return { accepted: true, rule: null }
}

const firstIp = (text: string): string | null => {
  const ip = text.split(/[-/]/)[0]?.trim() ?? ''
  return parseIp(ip) === null ? null : ip
}

const firstPort = (text: string, fallback: number): number => {
  const port = parseInt(text, 10)
  return Number.isNaN(port) ? fallback : port
}

export interface Translated {
  packet: Packet
  /** Правило, которое сработало; null - ни одно не подошло. */
  rule: NatRule | null
}

/** Подмена получателя. Происходит до выбора маршрута и до Firewall. ownIp - адрес роутера, на который укажет redirect. */
export function applyDstNat(world: World, packet: Packet, ownIp: string): Translated {
  const rule = findNat(world, 'dstnat', packet)
  if (!rule || rule.action === 'accept') return { packet, rule }
  // Пустой To Addresses: меняется только порт, а пакет остаётся роутеру.
  const dst = rule.action === 'redirect' ? ownIp : (firstIp(rule.toAddresses) ?? packet.dst)
  return { rule, packet: { ...packet, dst, dstPort: firstPort(rule.toPorts, packet.dstPort), natState: ['dstnat'] } }
}

/** Подмена отправителя. Происходит последней, уже после Firewall. ownIp - адрес роутера на выходе: его подставит masquerade. */
export function applySrcNat(world: World, packet: Packet, ownIp: string): Translated {
  const rule = findNat(world, 'srcnat', packet)
  if (!rule || rule.action === 'accept') return { packet, rule }
  const src = rule.action === 'masquerade' ? ownIp : (firstIp(rule.toAddresses) ?? packet.src)
  return { rule, packet: { ...packet, src } }
}
