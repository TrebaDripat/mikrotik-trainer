import { Cctv, Globe, Laptop, Router, Smartphone, UserRound, type LucideIcon } from 'lucide-react'
import type { ExtraProbeId } from '@/core/sim/extra'
import type { MapNodeId, ProbeId } from '@/core/sim/types'

/** Рисунок сети: где стоит узел, чем он связан с роутером и какими пакетами его проверяют. */
export interface MapNode {
  id: MapNodeId
  label: string
  icon: LucideIcon
  /** Центр значка: x в процентах ширины схемы, y в пикселях. */
  x: number
  y: number
  /** От роутера лучи идут вниз, поэтому его подпись стоит сбоку. */
  labelSide: 'below' | 'right'
  probes: ProbeId[]
  /** Проверки, которые добавляются, когда ученик дошёл до их темы. */
  extra?: ExtraProbeId[]
}

export const MAP_HEIGHT = 150

export const NODES: MapNode[] = [
  { id: 'internet', label: 'Интернет', icon: Globe, x: 13, y: 24, labelSide: 'below', probes: ['laptop-internet'] },
  { id: 'router', label: 'Роутер', icon: Router, x: 50, y: 24, labelSide: 'right', probes: ['router-internet'], extra: ['router-closed', 'router-care'] },
  { id: 'laptop', label: 'Ноутбук', icon: Laptop, x: 13, y: 106, labelSide: 'below', probes: ['laptop-address'] },
  { id: 'camera', label: 'Камера', icon: Cctv, x: 38, y: 106, labelSide: 'below', probes: ['camera-address', 'outside-camera'], extra: ['vpn-camera'] },
  { id: 'phone', label: 'Телефон', icon: Smartphone, x: 63, y: 106, labelSide: 'below', probes: ['phone-internet'] },
  { id: 'guest', label: 'Гость', icon: UserRound, x: 88, y: 106, labelSide: 'below', probes: ['guest-internet', 'guest-isolation'], extra: ['guest-speed'] },
]

export const mapNode = (id: MapNodeId): MapNode => NODES.find((node) => node.id === id) ?? NODES[0]!

/** Все дороги идут через роутер: from - он, to - сосед. */
export interface MapLink {
  to: Exclude<MapNodeId, 'router'>
  kind: 'cable' | 'wifi'
}

export const LINKS: MapLink[] = [
  { to: 'internet', kind: 'cable' },
  { to: 'laptop', kind: 'cable' },
  { to: 'camera', kind: 'cable' },
  { to: 'phone', kind: 'wifi' },
  { to: 'guest', kind: 'wifi' },
]

/** Что проверяет пакет. Стоит после «Проверяю:». */
export const PROBE_TITLE: Record<ProbeId, string> = {
  'router-internet': 'роутер выходит в интернет',
  'laptop-address': 'ноутбук просит адрес',
  'camera-address': 'камера просит свой постоянный адрес',
  'laptop-internet': 'ноутбук открывает сайт',
  'outside-camera': 'телефон снаружи открывает камеру',
  'phone-internet': 'телефон открывает сайт по Wi-Fi',
  'guest-internet': 'гость открывает сайт',
  'guest-isolation': 'гость пробует зайти на домашние устройства',
  'router-closed': 'чужой стучится в сам роутер',
  'guest-speed': 'гость качает большой файл',
  'vpn-camera': 'сотрудник из дома открывает камеру через VPN',
  'router-care': 'есть ли копия, верны ли часы, свежая ли система',
}

export interface Spot {
  x: number
  y: number
}

const between = (from: Spot, to: Spot, part: number): Spot => ({ x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part })

/** Где лежит остановленный пакет: на дороге перед узлом, который его не пустил, или у порога, если он никуда не ушёл. */
export function stopSpot(path: MapNodeId[]): Spot {
  const last = mapNode(path.at(-1) ?? 'router')
  const before = path.at(-2)
  if (before) return between(mapNode(before), last, 0.64)
  return between(last, mapNode(last.id === 'router' ? 'internet' : 'router'), 0.27)
}
