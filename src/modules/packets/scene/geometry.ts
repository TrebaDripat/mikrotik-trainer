import type { NodeId } from '../scenarios/types'

/**
 * Где что стоит на сцене. Чистая арифметика от размера рамки: слева локальная сеть, справа интернет,
 * между ними роутер от края до края, мимо него не пройти. Посылка ездит по двум «рельсам»:
 * верхний ведёт к ноутбуку и провайдеру, нижний к камере, сайту и телефону.
 */

export interface Point {
  x: number
  y: number
}

export interface Box extends Point {
  w: number
  h: number
}

export type CableId = 'laptop' | 'camera' | 'wan' | 'site' | 'phone'

/** На меньшей рамке сцена рисуется такой же, но уменьшенной. */
export const MIN_SIZE = { w: 940, h: 548 }
/** Мельче надписи уже не прочитать: дальше сцена прокручивается внутри своей рамки. */
const MIN_SCALE = 0.84

/** Во сколько раз уменьшить сцену, чтобы она вошла в рамку целиком. */
export const sceneScale = (width: number): number => Math.min(1, Math.max(MIN_SCALE, width / MIN_SIZE.w))
export const CARD = { w: 258, h: 190 }
/** Лишняя строка на посылке: зачёркнутый старый адрес над новым. */
export const OLD_LINE = 26
/** Копия «для всех», которую получает камера: меньше настоящей посылки. */
export const COPY = { w: 200, h: 76 }

const PAD = 14
const GAP = 10
const ROUTER_W = 320
const TOP_H = 84
const CAMERA_H = 62
const FAR_H = 80

export interface Geometry {
  w: number
  h: number
  /** Левая и правая стенки роутера. */
  left: number
  right: number
  nodes: Record<NodeId, Box>
  /** Центр посылки, когда она стоит у узла. У роутера это место внутри него, на столе. */
  docks: Record<NodeId, Point>
  header: Box
  desk: Box
  page: Box
  /** Ход кабеля, точка за точкой, всегда от дальнего конца к роутеру. */
  cables: Record<CableId, Point[]>
}

export function sceneGeometry(width: number, height: number): Geometry {
  const w = Math.max(Math.round(width), MIN_SIZE.w)
  const h = Math.max(Math.round(height), MIN_SIZE.h)
  const spare = h - MIN_SIZE.h
  const left = Math.round((w - ROUTER_W) / 2)
  const right = w - left
  const half = CARD.w / 2

  const topY = 34 + Math.round(spare * 0.08)
  const rail = topY + TOP_H + 12 + CARD.h / 2 + Math.round(spare * 0.2)
  const farW = Math.min(190, Math.floor((left - PAD - 16) / 2))
  const providerW = Math.max(288, farW * 2 + 8)

  const nodes: Geometry['nodes'] = {
    laptop: { x: PAD, y: topY, w: 264, h: TOP_H },
    camera: { x: PAD, y: h - PAD - CAMERA_H, w: 264, h: CAMERA_H },
    router: { x: left, y: 8, w: ROUTER_W, h: h - 16 },
    provider: { x: w - PAD - providerW, y: topY, w: providerW, h: TOP_H },
    site: { x: w - PAD - farW * 2 - 8, y: h - PAD - FAR_H, w: farW, h: FAR_H },
    phone: { x: w - PAD - farW, y: h - PAD - FAR_H, w: farW, h: FAR_H },
  }
  const above = (box: Box) => box.y - GAP - CARD.h / 2 - Math.round(spare * 0.08)
  const siteX = nodes.site.x + farW / 2
  const docks: Geometry['docks'] = {
    laptop: { x: PAD + half, y: rail },
    camera: { x: PAD + half, y: above(nodes.camera) },
    router: { x: w / 2, y: rail },
    provider: { x: w - PAD - half, y: rail },
    site: { x: Math.max(siteX, right + 8 + half), y: above(nodes.site) },
    phone: { x: w - PAD - half, y: above(nodes.phone) },
  }

  const topEdge = topY + TOP_H
  const desk: Box = { x: left + 12, y: rail - (CARD.h + OLD_LINE) / 2 - 6, w: ROUTER_W - 24, h: CARD.h + OLD_LINE + 12 }
  const pageY = desk.y + desk.h + 8

  return {
    w,
    h,
    left,
    right,
    nodes,
    docks,
    header: { x: left + 12, y: 16, w: ROUTER_W - 24, h: desk.y - 8 - 16 },
    desk,
    page: { x: left + 12, y: pageY, w: ROUTER_W - 24, h: h - 20 - pageY },
    cables: {
      laptop: [{ x: docks.laptop.x, y: topEdge }, docks.laptop, { x: left, y: rail }],
      camera: [{ x: docks.camera.x, y: nodes.camera.y }, docks.camera, { x: left, y: docks.camera.y }],
      wan: [
        { x: w - 190, y: topEdge },
        { x: w - 190, y: rail },
        { x: right, y: rail },
      ],
      site: [
        { x: siteX, y: nodes.site.y },
        { x: siteX, y: docks.site.y },
        { x: w - 110, y: docks.site.y },
        { x: w - 110, y: topEdge },
      ],
      phone: [
        { x: w - 70, y: nodes.phone.y },
        { x: w - 70, y: topEdge },
      ],
    },
  }
}

const HOME: NodeId[] = ['laptop', 'camera']

/** Точки, через которые проходит центр посылки. Последняя - место, где она остановится. */
export function route(geo: Geometry, path: NodeId[]): Point[] {
  return path.flatMap((node, index) => {
    const from = path[index - 1]
    const dock = geo.docks[node]
    if (!from) return [dock]
    // Сосед соседу: через порты роутера, но мимо его стола.
    if (HOME.includes(from) && HOME.includes(node)) {
      const turn = geo.left - 40
      return [{ x: turn, y: geo.docks[from].y }, { x: turn, y: dock.y }, dock]
    }
    if (from === 'camera' || node === 'camera') return [{ x: geo.left, y: geo.docks.camera.y }, dock]
    return [dock]
  })
}

export interface LitCable {
  id: CableId
  /** Посылка идёт к роутеру или от него. */
  inward: boolean
}

/** Какие кабели светятся и в какую сторону по ним бежит посылка. */
export function litCables(path: NodeId[], shout: boolean): LitCable[] {
  const lit = path.slice(1).flatMap((to, index): LitCable[] => {
    const from = path[index]!
    if (HOME.includes(from) && HOME.includes(to)) return [{ id: from as CableId, inward: true }, { id: to as CableId, inward: false }]
    if (from === 'router') return [{ id: to === 'provider' ? 'wan' : (to as CableId), inward: false }]
    if (to === 'router') return [{ id: from === 'provider' ? 'wan' : (from as CableId), inward: true }]
    return [from === 'provider' ? { id: to as CableId, inward: false } : { id: from as CableId, inward: true }]
  })
  // Крик слышит и камера: её кабель светится вместе с главным.
  return shout ? [...lit, { id: 'camera', inward: false }] : lit
}

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)

/** Доли пути, на которых посылка проходит каждую точку: скорость на всех отрезках одинаковая. */
export function pathTimes(points: Point[]): number[] {
  const steps = points.map((point, index) => (index === 0 ? 0 : distance(points[index - 1]!, point)))
  const total = steps.reduce((sum, part) => sum + part, 0)
  let passed = 0
  return steps.map((part) => (total === 0 ? 0 : (passed += part) / total))
}

export const pathLength = (points: Point[]): number => points.reduce((sum, point, index) => (index === 0 ? 0 : sum + distance(points[index - 1]!, point)), 0)

/** Ломаная со скруглёнными углами, как лежит настоящий кабель. */
export function cablePath(points: Point[], radius = 22): string {
  return points
    .map((point, index) => {
      const before = points[index - 1]
      const after = points[index + 1]
      if (!before) return `M${point.x} ${point.y}`
      if (!after) return `L${point.x} ${point.y}`
      const toward = (to: Point) => {
        const share = Math.min(radius / distance(point, to), 0.5)
        return `${point.x + (to.x - point.x) * share} ${point.y + (to.y - point.y) * share}`
      }
      return `L${toward(before)} Q${point.x} ${point.y} ${toward(after)}`
    })
    .join(' ')
}

/** Стрелки на кабеле: видно, куда едет посылка, даже когда ничего не движется. */
export function cableArrows(points: Point[], inward: boolean, gap = 24): (Point & { angle: number })[] {
  return points.slice(1).flatMap((to, index) => {
    const from = points[index]!
    const length = distance(from, to)
    const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI + (inward ? 0 : 180)
    const count = Math.floor((length - 16) / gap)
    return Array.from({ length: Math.max(count, 0) }, (_, mark) => {
      const share = (16 + gap / 2 + mark * gap) / length
      return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share, angle }
    }).filter((mark) => distance(mark, to) > 14)
  })
}
