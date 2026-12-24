/** Память свитча: какой MAC за каким портом. Свитч узнаёт только отправителей. */
export type HostId = 'pc' | 'printer' | 'camera' | 'tv'

export interface Host {
  id: HostId
  name: string
  mac: string
  port: string
}

export const HOSTS: readonly Host[] = [
  { id: 'pc', name: 'Компьютер', mac: 'A4:5E:60:11:22:33', port: 'ether2' },
  { id: 'printer', name: 'Принтер', mac: '00:1B:A9:12:34:56', port: 'ether3' },
  { id: 'camera', name: 'Камера', mac: 'B8:27:EB:44:55:66', port: 'ether4' },
  { id: 'tv', name: 'Телевизор', mac: '7C:1C:4E:0A:0B:0C', port: 'ether5' },
]

export const hostById = (id: HostId): Host => HOSTS.find((host) => host.id === id)!

/** Кому адресован кадр: устройству или всем сразу. */
export type Goal = HostId | 'all'

export interface Delivery {
  /** Память после этого кадра, в порядке, в котором свитч узнавал устройства. */
  memory: HostId[]
  /** Кому кадр достался. */
  received: HostId[]
  /** Почему именно им: всем адресован, порт известен или искали наугад. */
  reason: 'broadcast' | 'known' | 'flood'
  /** Отправителя свитч увидел впервые. */
  learned: boolean
}

export function deliver(memory: HostId[], from: HostId, to: Goal): Delivery {
  const learned = !memory.includes(from)
  const next = learned ? [...memory, from] : memory
  const others = HOSTS.map((host) => host.id).filter((id) => id !== from)
  if (to === 'all') return { memory: next, received: others, reason: 'broadcast', learned }
  if (next.includes(to)) return { memory: next, received: [to], reason: 'known', learned }
  return { memory: next, received: others, reason: 'flood', learned }
}
