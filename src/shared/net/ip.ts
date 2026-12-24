/** Чистая арифметика IPv4: без состояния и без UI. */

export function parseIp(text: string): number | null {
  const parts = text.trim().split('.')
  if (parts.length !== 4) return null
  let value = 0
  for (const part of parts) {
    if (!/^[0-9]{1,3}$/.test(part)) return null
    const octet = Number(part)
    if (octet > 255) return null
    value = value * 256 + octet
  }
  return value
}

export function formatIp(value: number): string {
  return [24, 16, 8, 0].map((shift) => Math.floor(value / 2 ** shift) % 256).join('.')
}

export function maskValue(prefix: number): number {
  return 2 ** 32 - 2 ** (32 - prefix)
}

/** /24 -> 255.255.255.0 */
export function maskText(prefix: number): string {
  return formatIp(maskValue(prefix))
}

export interface Cidr {
  ip: number
  prefix: number
}

/** Разбирает «192.168.88.1/24». Без маски, как и WinBox, считает адрес одиночным (/32). */
export function parseCidr(text: string): Cidr | null {
  const [ipText = '', prefixText, extra] = text.trim().split('/')
  const ip = parseIp(ipText)
  if (ip === null || extra !== undefined) return null
  if (prefixText === undefined) return { ip, prefix: 32 }
  if (!/^[0-9]{1,2}$/.test(prefixText)) return null
  const prefix = Number(prefixText)
  return prefix <= 32 ? { ip, prefix } : null
}

export interface SubnetInfo {
  prefix: number
  size: number
  network: number
  broadcast: number
  /** Первый и последний адрес, который можно выдать устройству. */
  first: number
  last: number
  usable: number
}

export function subnetOf(ip: number, prefix: number): SubnetInfo {
  const size = 2 ** (32 - prefix)
  const network = Math.floor(ip / size) * size
  const broadcast = network + size - 1
  // /31 и /32 особые: служебных адресов в них нет.
  const plain = prefix <= 30
  return {
    prefix,
    size,
    network,
    broadcast,
    first: plain ? network + 1 : network,
    last: plain ? broadcast - 1 : broadcast,
    usable: plain ? size - 2 : size,
  }
}

export function sameSubnet(a: number, b: number, prefix: number): boolean {
  return subnetOf(a, prefix).network === subnetOf(b, prefix).network
}

export function inCidr(ip: string, cidr: string): boolean {
  const address = parseIp(ip)
  const net = parseCidr(cidr)
  return address !== null && net !== null && sameSubnet(address, net.ip, net.prefix)
}

/** «Сеть/маска» для адреса интерфейса: 192.168.88.1/24 -> 192.168.88.0/24 */
export function networkOf(cidr: string): string | null {
  const net = parseCidr(cidr)
  return net ? `${formatIp(subnetOf(net.ip, net.prefix).network)}/${net.prefix}` : null
}

export interface IpRange {
  from: number
  to: number
}

/** Диапазоны пула: «192.168.88.2-192.168.88.254,192.168.88.10». */
export function parseRanges(text: string): IpRange[] | null {
  const ranges: IpRange[] = []
  for (const piece of text.split(',')) {
    const [fromText = '', toText, extra] = piece.trim().split('-')
    const from = parseIp(fromText)
    const to = toText === undefined ? from : parseIp(toText)
    if (from === null || to === null || extra !== undefined || to < from) return null
    ranges.push({ from, to })
  }
  return ranges
}

export type AddressKind = 'private' | 'public' | 'link-local' | 'broadcast' | 'unspecified' | 'loopback'

const PRIVATE = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10']

/** «Серый» адрес - private, «белый» - public. */
export function addressKind(ip: string): AddressKind {
  if (ip === '0.0.0.0') return 'unspecified'
  if (ip === '255.255.255.255') return 'broadcast'
  if (inCidr(ip, '169.254.0.0/16')) return 'link-local'
  if (inCidr(ip, '127.0.0.0/8')) return 'loopback'
  return PRIVATE.some((net) => inCidr(ip, net)) ? 'private' : 'public'
}
