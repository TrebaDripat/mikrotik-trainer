import { formatIp, parseCidr, parseIp, subnetOf } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'

/**
 * Этаж - это сеть 192.168.88.0/24. Маска ставит на нём стены, адрес устройства - место в комнате.
 * Внутри модуля вместо полного адреса ходит только последнее число, 0-255: остальное у всех одинаковое.
 */
export const PREFIXES = [24, 25, 26, 27, 28, 29, 30]

const BASE = parseCidr(PLAN.lanNetwork)!.ip

export const addressOf = (octet: number): string => formatIp(BASE + octet)
const octetOf = (ip: string): number => parseIp(ip)! - BASE

export type DeviceId = 'router' | 'camera' | 'printer' | 'tv' | 'laptop'
export type Octets = Record<DeviceId, number>

export const DEVICE_IDS: DeviceId[] = ['router', 'camera', 'printer', 'tv', 'laptop']

/** Телевизор стоит рядом с ноутбуком: RouterOS раздаёт адреса с конца пула. */
export const START_OCTETS: Octets = {
  router: octetOf(PLAN.lanGateway),
  camera: octetOf(PLAN.cameraAddress),
  printer: 77,
  tv: 253,
  laptop: octetOf(PLAN.laptopAddress),
}

export interface Room {
  prefix: number
  /** Номер по порядку, с нуля. */
  index: number
  size: number
  /** Адрес сети и широковещательный: «табличка на двери» и «громкоговоритель». */
  network: number
  broadcast: number
  first: number
  last: number
  seats: number
}

export const roomCount = (prefix: number): number => 2 ** (prefix - 24)

export function roomOf(octet: number, prefix: number): Room {
  const net = subnetOf(BASE + octet, prefix)
  const network = net.network - BASE
  return {
    prefix,
    index: network / net.size,
    size: net.size,
    network,
    broadcast: net.broadcast - BASE,
    first: net.first - BASE,
    last: net.last - BASE,
    seats: net.usable,
  }
}

export function roomsOf(prefix: number): Room[] {
  const size = 256 / roomCount(prefix)
  return Array.from({ length: roomCount(prefix) }, (_, index) => roomOf(index * size, prefix))
}

export type AddressProblem = { kind: 'network' | 'broadcast' } | { kind: 'taken'; by: DeviceId }

/** Что не так с адресом устройства при такой маске; null - всё в порядке. */
export function problemOf(id: DeviceId, octets: Octets, prefix: number): AddressProblem | null {
  const octet = octets[id]
  const room = roomOf(octet, prefix)
  if (octet === room.network) return { kind: 'network' }
  if (octet === room.broadcast) return { kind: 'broadcast' }
  const by = DEVICE_IDS.find((other) => other !== id && octets[other] === octet)
  return by ? { kind: 'taken', by } : null
}

/** Последнее число адреса из поля ввода; null - такого числа в адресе не бывает. */
export function parseOctet(text: string): number | null {
  const value = Number(text)
  return text.trim() !== '' && Number.isInteger(value) && value >= 0 && value <= 255 ? value : null
}

export type Relation = 'self' | 'direct' | 'wall' | 'broken'

/** Видит ли одно устройство другое напрямую или между ними стена. */
export function relation(from: DeviceId, to: DeviceId, octets: Octets, prefix: number): Relation {
  if (from === to) return 'self'
  if (problemOf(from, octets, prefix) || problemOf(to, octets, prefix)) return 'broken'
  return roomOf(octets[from], prefix).index === roomOf(octets[to], prefix).index ? 'direct' : 'wall'
}

export function hasRouter(room: Room, octets: Octets): boolean {
  return roomOf(octets.router, room.prefix).index === room.index && !problemOf('router', octets, room.prefix)
}

/** Какой адрес дать роутеру в этой комнате: свой, если он уже здесь, иначе первый свободный. */
export function routerSeat(room: Room, octets: Octets): number | null {
  if (hasRouter(room, octets)) return octets.router
  const taken = new Set(DEVICE_IDS.map((id) => octets[id]))
  for (let octet = room.first; octet <= room.last; octet++) if (!taken.has(octet)) return octet
  return null
}

export type StripCell =
  | { kind: 'door' | 'seat' | 'speaker'; octet: number; devices: DeviceId[] }
  | { kind: 'gap'; from: number; to: number; count: number }

/** Комната крупно: табличка, места с устройствами, громкоговоритель. Длинные ряды пустых мест свёрнуты. */
export function roomStrip(room: Room, octets: Octets): StripCell[] {
  const devicesAt = (octet: number) => DEVICE_IDS.filter((id) => octets[id] === octet)
  const shown = new Set([room.first, room.last])
  for (let octet = room.first; octet <= room.last; octet++) if (room.size <= 8 || devicesAt(octet).length > 0) shown.add(octet)

  const cells: StripCell[] = [{ kind: 'door', octet: room.network, devices: devicesAt(room.network) }]
  let previous = room.network
  for (const octet of [...shown].sort((a, b) => a - b)) {
    const free = octet - previous - 1
    if (free === 1) cells.push({ kind: 'seat', octet: octet - 1, devices: [] })
    if (free > 1) cells.push({ kind: 'gap', from: previous + 1, to: octet - 1, count: free })
    cells.push({ kind: 'seat', octet, devices: devicesAt(octet) })
    previous = octet
  }
  cells.push({ kind: 'speaker', octet: room.broadcast, devices: devicesAt(room.broadcast) })
  return cells
}
