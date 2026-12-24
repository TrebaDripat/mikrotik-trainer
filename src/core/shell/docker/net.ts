import type { Machine } from '../types'
import { dockerOf, findNetwork } from './state'
import { short } from './text'
import type { Container, Network } from './types'

/** Сети контейнеров: кого слышно по имени, куда ведёт адрес и открыта ли там дверь. */

const IP = /^\d+(\.\d+){3}$/
export const gatewayOf = (network: Network) => network.subnet.replace(/0\.0\/16$/, '0.1')

/** Свободный адрес: .1 занял сам сервер, дальше по порядку. Адрес остановленного достаётся следующему. */
export function freeIp(m: Machine, network: Network): string {
  const taken = new Set(dockerOf(m).containers.map((item) => item.ips[network.name]))
  let last = 2
  while (taken.has(network.subnet.replace(/0\/16$/, String(last)))) last++
  return network.subnet.replace(/0\/16$/, String(last))
}

/** Имя превращается в адрес. По именам видны только соседи по своей сети: в сети bridge, которая даётся по умолчанию, имён нет. */
export function resolveFrom(m: Machine, c: Container, host: string): string | null {
  if (IP.test(host)) return host
  if (host === 'localhost') return '127.0.0.1'
  if (c.networks.includes('host')) return m.dns[host] ?? null
  if (host === short(c.id)) return Object.values(c.ips)[0] ?? null
  for (const name of c.networks) {
    if (name === 'bridge') continue
    const peer = dockerOf(m).containers.find((item) => item.ips[name] && [item.name, short(item.id), ...item.aliases].includes(host))
    if (peer) return peer.ips[name]!
  }
  // Остальное спрашивают у настоящего DNS. Имена из /etc/hosts сервера контейнеру не видны, а они все без точек.
  return host.includes('.') ? (m.dns[host] ?? null) : null
}

/** Контейнер, которому сервер отдаёт этот порт. Проброшенный на 127.0.0.1 виден только с самого сервера. */
export function publishedAt(m: Machine, port: number, local: boolean): { container: Container; inner: number } | null {
  for (const container of m.docker?.containers ?? []) {
    if (container.state !== 'running') continue
    const hit = container.ports.find((item) => item.host === port && (local || !item.ip.startsWith('127.')))
    if (hit) return { container, inner: hit.inner }
    // --network host: своей сети у контейнера нет, он слушает прямо на сервере.
    if (container.networks.includes('host') && container.listen.some((item) => item.port === port && (local || item.ip !== '127.0.0.1'))) return { container, inner: port }
  }
  return null
}

/** Программа внутри уже готова: база после первого запуска ещё пару секунд создаёт себя. */
export const isReady = (m: Machine, c: Container) => c.state === 'running' && Number(c.running?.readyAt ?? 0) <= m.now

/** Кто стоит за дверью: контейнер, программа самого сервера или причина, почему не открыли. */
export type Door = { to: Container; port: number } | 'server' | 'refused' | 'timeout' | 'unreachable'

/** Постучаться из контейнера. localhost внутри контейнера - это он сам, а не сервер. */
export function knock(m: Machine, from: Container, ip: string, port: number): Door {
  const own = from.networks.includes('host')
  const door = (c: Container, at: number, near: boolean): Door => (isReady(m, c) && c.listen.some((item) => item.port === at && item.proto === 'tcp' && (near || item.ip !== '127.0.0.1')) ? { to: c, port: at } : 'refused')
  if (ip.startsWith('127.') && !own) return door(from, port, true)
  const network = from.networks.map((name) => findNetwork(m, name)).find((item) => item?.subnet && ip.startsWith(item.subnet.replace(/0\.0\/16$/, '')))
  const server = ip.startsWith('127.') || ip === m.ip || ip === m.dns['shop.example'] || (network && gatewayOf(network) === ip)
  if (server) {
    // Запрос контейнера к самому серверу приходит через его экран, как и чужой.
    if (!own && m.firewall.on && !m.firewall.allow.includes(port)) return 'timeout'
    const published = publishedAt(m, port, own)
    if (published) return door(published.container, published.inner, false)
    return m.procs.some((proc) => !proc.container && proc.ports.some((item) => item.port === port && (own || item.ip !== '127.0.0.1'))) ? 'server' : 'refused'
  }
  if (!network) return 'timeout'
  const peer = dockerOf(m).containers.find((item) => item.ips[network.name] === ip)
  return peer ? door(peer, port, peer.id === from.id) : 'unreachable'
}
