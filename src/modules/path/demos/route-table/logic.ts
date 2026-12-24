import { inCidr, parseCidr } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'

export type RouteId = 'isp' | 'spare' | 'branches' | 'branch' | 'lan' | 'guest'

export interface Route {
  id: RouteId
  dst: string
  gateway: string
  distance: number
  note: string
  /** Сеть рядом: строку создал сам роутер. */
  connected?: boolean
}

export const ROUTES: readonly Route[] = [
  { id: 'isp', dst: '0.0.0.0/0', gateway: PLAN.ispGateway, distance: 1, note: 'основной провайдер' },
  { id: 'spare', dst: '0.0.0.0/0', gateway: '198.51.100.129', distance: 2, note: 'запасной провайдер, линия /30' },
  { id: 'branches', dst: '192.168.0.0/16', gateway: '10.0.0.6', distance: 1, note: 'все остальные филиалы' },
  { id: 'branch', dst: '192.168.99.0/24', gateway: '10.0.0.2', distance: 1, note: 'второй офис' },
  { id: 'lan', dst: PLAN.lanNetwork, gateway: PLAN.bridgeName, distance: 0, note: 'офис, сеть рядом', connected: true },
  { id: 'guest', dst: PLAN.guestNetwork, gateway: PLAN.guestVlanName, distance: 0, note: 'гости, сеть рядом', connected: true },
]

export const prefixOf = (route: Route): number => parseCidr(route.dst)!.prefix

export interface Choice {
  /** Включённые строки, в чью сеть попадает адрес. */
  matched: RouteId[]
  winner: Route | null
  /** Проиграл только из-за Distance: та же сеть, число больше. */
  rival: Route | null
  /** Подходил, но описывает сеть шире. */
  wider: Route | null
}

export function choose(ip: string, off: readonly RouteId[]): Choice {
  const matched = ROUTES.filter((route) => !off.includes(route.id) && inCidr(ip, route.dst))
  const ranked = [...matched].sort((a, b) => prefixOf(b) - prefixOf(a) || a.distance - b.distance)
  const winner = ranked[0] ?? null
  return {
    matched: matched.map((route) => route.id),
    winner,
    rival: ranked.find((route) => route !== winner && route.dst === winner?.dst) ?? null,
    wider: ranked.find((route) => route.dst !== winner?.dst) ?? null,
  }
}

/** Почему выиграла именно эта строка. */
export function explain(choice: Choice): string {
  const { winner, rival, wider } = choice
  if (!winner) return 'Не подошла ни одна строка. Роутер выбросит пакет и сообщит, что дороги нет.'
  if (rival) return `Сеть в двух строках одна и та же, ${winner.dst}. Решает Distance: ${winner.distance} меньше, чем ${rival.distance}. Вторая ждёт, пока первая не пропадёт.`
  const prefix = prefixOf(winner)
  if (wider) return `Подошло строк: ${choice.matched.length}. Выиграла самая узкая: /${prefix} точнее, чем /${prefixOf(wider)}.`
  return prefix === 0 ? 'Отдельной строки про этот адрес нет, осталась только «все остальные».' : `Подошла одна строка, ${winner.dst}. Выбирать не из чего.`
}
