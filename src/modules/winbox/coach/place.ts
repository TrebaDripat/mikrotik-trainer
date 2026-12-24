/** Геометрия подсветки. Координаты - пиксели от левого верхнего угла макета. */
export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export type Side = 'right' | 'left' | 'below' | 'above'

export interface Place {
  side: Side
  x: number
  y: number
  /** Где на краю бирки стоит стрелка, чтобы смотреть на середину цели. */
  arrow: number
}

/** Между целью и биркой помещаются рамка и стрелка. */
const GAP = 16
const EDGE = 6
/** Ближе к углу бирки стрелка не подходит. */
const CORNER = 14

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

export function union(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}

/** Общая часть двух прямоугольников или null. */
export function intersect(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  const w = Math.min(a.x + a.w, b.x + b.w) - x
  const h = Math.min(a.y + a.h, b.y + b.h) - y
  return w > 0 && h > 0 ? { x, y, w, h } : null
}

/** Что останется от a, если сверху положить b: до четырёх полос вокруг выреза. */
export function minus(a: Box, b: Box): Box[] {
  const cut = intersect(a, b)
  if (!cut) return [a]
  const right = cut.x + cut.w
  const bottom = cut.y + cut.h
  return [
    { ...a, h: cut.y - a.y },
    { ...a, y: bottom, h: a.y + a.h - bottom },
    { x: a.x, y: cut.y, w: cut.x - a.x, h: cut.h },
    { x: right, y: cut.y, w: a.x + a.w - right, h: cut.h },
  ].filter((piece) => piece.w > 0 && piece.h > 0)
}

/**
 * Место для бирки: первая сторона из order, где бирка целиком внутри макета и не закрывает ни цель, ни avoid.
 * Если тесно, жертвуем avoid, а сама цель остаётся открытой, пока это вообще возможно.
 */
export function placeTag(target: Box, tag: { w: number; h: number }, bounds: { w: number; h: number }, order: Side[], avoid: Box[] = []): Place {
  const cx = target.x + target.w / 2
  const cy = target.y + target.h / 2
  const maxX = Math.max(EDGE, bounds.w - tag.w - EDGE)
  const maxY = Math.max(EDGE, bounds.h - tag.h - EDGE)
  const at = (side: Side): Place => {
    if (side === 'below' || side === 'above') {
      const x = clamp(cx - tag.w / 2, EDGE, maxX)
      return { side, x, y: side === 'below' ? target.y + target.h + GAP : target.y - GAP - tag.h, arrow: clamp(cx - x, CORNER, Math.max(CORNER, tag.w - CORNER)) }
    }
    const y = clamp(cy - tag.h / 2, EDGE, maxY)
    return { side, x: side === 'right' ? target.x + target.w + GAP : target.x - GAP - tag.w, y, arrow: clamp(cy - y, CORNER, Math.max(CORNER, tag.h - CORNER)) }
  }
  const fits = ({ x, y }: Place, others: Box[]) =>
    x >= EDGE && y >= EDGE && x <= bounds.w - tag.w - EDGE && y <= bounds.h - tag.h - EDGE && !others.some((other) => overlaps({ x, y, ...tag }, other))
  const places = order.map(at)
  const best = places.find((place) => fits(place, [target, ...avoid])) ?? places.find((place) => fits(place, [target]))
  if (best) return best
  const tight = places[0] ?? at('below')
  return { ...tight, x: clamp(tight.x, EDGE, maxX), y: clamp(tight.y, EDGE, maxY) }
}
