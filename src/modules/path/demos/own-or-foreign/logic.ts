import { formatIp, inCidr, parseIp, subnetOf } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'

export const OWN = PLAN.laptopAddress
export const GATEWAY = PLAN.lanGateway

export type TargetId = 'camera' | 'site' | 'guest' | 'branch'

export interface Target {
  id: TargetId
  name: string
  ip: string
}

export const TARGETS: readonly Target[] = [
  { id: 'camera', name: 'Камера', ip: PLAN.cameraAddress },
  { id: 'site', name: 'Сайт', ip: PLAN.siteAddress },
  { id: 'guest', name: 'Гость', ip: '192.168.20.30' },
  { id: 'branch', name: 'Второй офис', ip: '192.168.99.20' },
]

/** Верная маска одна, /24. Остальные - частые опечатки: шире и уже, чем надо. */
export const PREFIXES = [16, 24, 25] as const
export type Prefix = (typeof PREFIXES)[number]

export interface Decision {
  ownNet: string
  targetNet: string
  same: boolean
  /** Кому ноутбук отдаст пакет. nobody - надо шлюзу, а шлюз сам оказался в чужой сети. */
  hand: 'neighbour' | 'gateway' | 'nobody'
  /** Дойдёт ли пакет хотя бы до того, кому его отдают. */
  works: boolean
}

const netOf = (ip: string, prefix: number) => formatIp(subnetOf(parseIp(ip)!, prefix).network)

export function decide(target: string, prefix: number): Decision {
  const ownNet = netOf(OWN, prefix)
  const targetNet = netOf(target, prefix)
  const same = ownNet === targetNet
  if (same) return { ownNet, targetNet, same, hand: 'neighbour', works: inCidr(target, PLAN.lanNetwork) }
  const reachable = netOf(GATEWAY, prefix) === ownNet
  return { ownNet, targetNet, same, hand: reachable ? 'gateway' : 'nobody', works: reachable }
}
