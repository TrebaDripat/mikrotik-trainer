import type { Point } from '../logic/floor'
import { hostOf, STAND_HOSTS, type Flight, type HostKey, type Side, type VlanId } from '../logic/vlan'

/** Размеры сцены VLAN в пикселях. Левая половина задана числами, правая - её зеркало, кабель занимает остальное. */
export const SCENE = { minWidth: 960, height: 304, hostWidth: 120, switchLeft: 184, switchWidth: 200, portWidth: 104, portHeight: 52, trunkPortWidth: 56, tubeHeight: 100 }

/** Чуть ниже середины: сверху остаётся место под название свитча. */
const CENTER = SCENE.height / 2 + 12
const TUBE_START = SCENE.switchLeft + SCENE.switchWidth
const X = {
  host: SCENE.hostWidth / 2,
  cable: (SCENE.hostWidth + SCENE.switchLeft) / 2,
  port: SCENE.switchLeft + 8 + SCENE.portWidth / 2,
  /** Внутри свитча, между портами устройств и портом кабеля. */
  inside: SCENE.switchLeft + 128,
  trunkPort: TUBE_START - SCENE.trunkPortWidth / 2,
}

export const mirror = (side: Side, x: number, width: number): number => (side === 'left' ? x : width - x)
export const hostX = (side: Side, width: number): number => mirror(side, X.host, width)
export const portX = (side: Side, width: number): number => mirror(side, X.port, width)
export const trunkPortX = (side: Side, width: number): number => mirror(side, X.trunkPort, width)
export const tube = (width: number) => ({ left: TUBE_START, width: width - 2 * TUBE_START, top: CENTER - SCENE.tubeHeight / 2 })

/** Устройства стоят в столбик, ровно по центру своей половины. */
export function rowY(id: HostKey): number {
  const { side } = hostOf(id)
  const column = STAND_HOSTS.filter((host) => host.side === side)
  return CENTER + (column.findIndex((host) => host.id === id) - (column.length - 1) / 2) * 84
}

/** Каждому цвету своя жила внутри кабеля. */
export const laneY = (vlan: VlanId): number => CENTER + (vlan === 10 ? -20 : 26)

/**
 * Точки, через которые пакет проходит на шаге index; последняя - где он остановился.
 * queue - какой он по счёту среди пакетов того же цвета: следующий стоит позади, а не поверх.
 */
export function packetPath(flight: Flight, index: number, queue: number, width: number): Point[] {
  const { event } = flight.steps[index]!
  const from = hostOf(flight.from).side
  const to = hostOf(flight.to).side
  const lane = laneY(flight.tag)
  const behind = (from === 'left' ? -1 : 1) * queue
  const at = (side: Side, x: number, y: number, step = 0): Point => ({ x: mirror(side, x, width) + behind * step, y })
  const start = rowY(flight.from)
  const finish = rowY(flight.to)
  const enter = from === to ? [at(from, X.inside, start), at(to, X.inside, finish)] : [at(to, X.trunkPort, lane), at(to, X.inside, finish)]
  switch (event) {
    case 'leave':
      return [at(from, X.cable, start)]
    case 'tag':
      return [at(from, X.port, start)]
    case 'trunk':
      // Оранжевый едет чуть впереди синего, чтобы их наклейки не перекрывались.
      return [at(from, X.trunkPort, lane), { x: width / 2 + behind * 92 + (flight.tag === 20 ? 64 : 0), y: lane }]
    case 'not-allowed':
      return [at(from, X.trunkPort, lane, 66)]
    case 'wrong-colour':
      return [enter[0]!, at(to, X.inside, finish, 66)]
    case 'untag':
      return [...enter, at(to, X.port, finish, 66)]
    case 'arrive':
      // Пришедшие лежат стопкой у получателя и не закрывают его порт.
      return [at(to, X.cable, finish + queue * 9, 9)]
  }
}
