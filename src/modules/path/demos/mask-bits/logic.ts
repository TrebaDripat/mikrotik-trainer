import { formatIp, maskText, subnetOf } from '@/shared/net/ip'

/** Четыре числа адреса, каждое восемью битами. */
export const bytesOf = (ip: number): string[] => formatIp(ip).split('.').map((part) => Number(part).toString(2).padStart(8, '0'))

export interface MaskFacts {
  mask: string
  network: string
  broadcast: string
  /** Сколько адресов всего и сколько можно раздать. */
  size: number
  usable: number
  /** Чем занят введённый адрес: два служебных раздавать нельзя. */
  role: 'host' | 'network' | 'broadcast'
}

export function factsOf(ip: number, prefix: number): MaskFacts {
  const net = subnetOf(ip, prefix)
  return {
    mask: maskText(prefix),
    network: formatIp(net.network),
    broadcast: formatIp(net.broadcast),
    size: net.size,
    usable: net.usable,
    role: ip === net.network ? 'network' : ip === net.broadcast ? 'broadcast' : 'host',
  }
}

const rules = new Intl.PluralRules('ru-RU')
/** 1 бит, 2 бита, 8 бит; 64 адреса, 256 адресов. */
export const bitsWord = (count: number) => (rules.select(count) === 'few' ? 'бита' : 'бит')
export const addressesWord = (count: number) => ({ one: 'адрес', few: 'адреса' } as Record<string, string>)[rules.select(count)] ?? 'адресов'

/** Где прошла черта, словами. */
export function borderText(prefix: number): string {
  const whole = Math.floor(prefix / 8)
  const place = ['первого', 'второго', 'третьего', 'четвёртого']
  return prefix % 8 === 0 ? `Черта ровно после ${place[whole - 1]} числа.` : `Черта прошла внутри ${place[whole]} числа.`
}

