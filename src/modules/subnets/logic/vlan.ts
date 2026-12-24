/** Стенд VLAN: два свитча, один кабель между ними. Чистая логика без картинки и без текстов. */
export type VlanId = 10 | 20
export const VLANS: VlanId[] = [10, 20]

export type Side = 'left' | 'right'
export type HostKey = 'accountant' | 'director' | 'guestLaptop' | 'server' | 'guestAp'

export interface StandHost {
  id: HostKey
  side: Side
  /** Порт свитча, в который воткнуто устройство. */
  port: string
}

export const STAND_HOSTS: StandHost[] = [
  { id: 'accountant', side: 'left', port: 'ether2' },
  { id: 'director', side: 'left', port: 'ether3' },
  { id: 'guestLaptop', side: 'left', port: 'ether4' },
  { id: 'server', side: 'right', port: 'ether2' },
  { id: 'guestAp', side: 'right', port: 'ether3' },
]

/** Связь между свитчами - ether5, как в шестом квесте тренажёра. */
export const TRUNK_PORT = 'ether5'

export interface Stand {
  /** Цвет порта каждого устройства. */
  access: Record<HostKey, VlanId>
  /** Какие VLAN пускает кабель между свитчами. */
  trunk: Record<VlanId, boolean>
}

export const START_STAND: Stand = {
  access: { accountant: 10, director: 10, guestLaptop: 20, server: 10, guestAp: 20 },
  trunk: { 10: true, 20: true },
}

export const hostOf = (id: HostKey): StandHost => STAND_HOSTS.find((host) => host.id === id)!
export const otherVlan = (vlan: VlanId): VlanId => (vlan === 10 ? 20 : 10)

export type FlightEvent =
  /** Пакет вышел из устройства, наклейки нет. */
  | 'leave'
  /** Порт на входе наклеил свой цвет. */
  | 'tag'
  /** Едет по кабелю между свитчами с наклейкой. */
  | 'trunk'
  /** Порт на выходе снял наклейку. */
  | 'untag'
  | 'arrive'
  /** Кабель не пускает этот VLAN. */
  | 'not-allowed'
  /** У порта получателя другой цвет. */
  | 'wrong-colour'

export interface FlightStep {
  event: FlightEvent
  /** Наклейка на пакете в этот момент. */
  tag: VlanId | null
}

export interface Flight {
  from: HostKey
  to: HostKey
  tag: VlanId
  outcome: 'delivered' | 'isolated' | 'blocked'
  steps: FlightStep[]
}

/** Путь пакета от устройства к устройству и место обрыва, если он не дошёл. */
export function sendPacket(stand: Stand, from: HostKey, to: HostKey): Flight {
  const tag = stand.access[from]
  const steps: FlightStep[] = [
    { event: 'leave', tag: null },
    { event: 'tag', tag },
  ]
  const crossesTrunk = hostOf(from).side !== hostOf(to).side
  if (crossesTrunk) {
    if (!stand.trunk[tag]) return { from, to, tag, outcome: 'blocked', steps: [...steps, { event: 'not-allowed', tag }] }
    steps.push({ event: 'trunk', tag })
  }
  if (stand.access[to] !== tag) return { from, to, tag, outcome: 'isolated', steps: [...steps, { event: 'wrong-colour', tag }] }
  return { from, to, tag, outcome: 'delivered', steps: [...steps, { event: 'untag', tag: null }, { event: 'arrive', tag: null }] }
}

/** «Пустить всех сразу»: каждый слева шлёт пакет своему собеседнику справа. */
export function sendAll(stand: Stand): Flight[] {
  return [sendPacket(stand, 'accountant', 'server'), sendPacket(stand, 'director', 'server'), sendPacket(stand, 'guestLaptop', 'guestAp')]
}

export interface PortRow {
  iface: string
  pvid: number
}

/** Bridge > Ports этого свитча. У ether5 PVID остаётся 1: по нему всё ходит с наклейками. */
export function portRows(stand: Stand, side: Side): PortRow[] {
  const access = STAND_HOSTS.filter((host) => host.side === side).map((host) => ({ iface: host.port, pvid: stand.access[host.id] }))
  return [...access, { iface: TRUNK_PORT, pvid: 1 }]
}

export interface VlanRow {
  vlan: VlanId
  tagged: string[]
  untagged: string[]
}

/** Bridge > VLANs этого свитча. Нет ни одного порта - нет и строки. */
export function vlanRows(stand: Stand, side: Side): VlanRow[] {
  return VLANS.map((vlan) => ({
    vlan,
    tagged: stand.trunk[vlan] ? [TRUNK_PORT] : [],
    untagged: STAND_HOSTS.filter((host) => host.side === side && stand.access[host.id] === vlan).map((host) => host.port),
  })).filter((row) => row.tagged.length + row.untagged.length > 0)
}
