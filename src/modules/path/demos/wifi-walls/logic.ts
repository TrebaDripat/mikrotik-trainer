/** Упрощённая модель: сигнал слабеет с расстоянием, и каждая стена на прямой отнимает своё. Отражений и мебели нет. */
export interface Point {
  x: number
  y: number
}

/** План офиса, метры. */
export const SIZE = { w: 12, h: 7 }

export type Material = 'drywall' | 'brick' | 'concrete'

/** Сколько дБ отнимает стена на 5 ГГц. Порядок величин верный, у настоящих стен разброс большой. */
export const LOSS: Record<Material, { name: string; db: number }> = {
  drywall: { name: 'гипсокартон', db: 4 },
  brick: { name: 'кирпич', db: 10 },
  concrete: { name: 'бетон', db: 18 },
}

export interface Wall {
  a: Point
  b: Point
  material: Material
}

/** Здесь сходятся все три стены. */
const JOINT: Point = { x: 6, y: 3.5 }

export const WALLS: readonly Wall[] = [
  { a: { x: 6, y: 0 }, b: JOINT, material: 'drywall' },
  { a: JOINT, b: { x: 6, y: 7 }, material: 'concrete' },
  { a: JOINT, b: { x: 12, y: 3.5 }, material: 'brick' },
]

/** Где в комнате сидит человек с телефоном: уровень меряем там, а не под точкой. */
export const ROOMS = [
  { id: 'common', name: 'Общая комната', who: 'Марина', at: { x: 1.6, y: 5.6 } },
  { id: 'director', name: 'Кабинет', who: 'директор', at: { x: 10.4, y: 1.2 } },
  { id: 'store', name: 'Склад', who: 'кладовщик', at: { x: 10.4, y: 5.8 } },
] as const

const side = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
/** Ноль считаем одной и той же стороной: луч точно через стык не проскочит между стенами. */
const apart = (a: Point, b: Point, c: Point, d: Point) => side(a, b, c) >= 0 !== side(a, b, d) >= 0
const crosses = (a: Point, b: Point, wall: Wall) => apart(a, b, wall.a, wall.b) && apart(wall.a, wall.b, a, b)

export const wallsBetween = (from: Point, to: Point): Material[] => WALLS.filter((wall) => crosses(from, to, wall)).map((wall) => wall.material)

/** −30 dBm в метре от точки, дальше минус 9 дБ на каждое удвоение расстояния. */
export function level(ap: Point, to: Point): number {
  const distance = Math.max(1, Math.hypot(ap.x - to.x, ap.y - to.y))
  const walls = wallsBetween(ap, to).reduce((all, material) => all + LOSS[material].db, 0)
  return Math.round(-30 - 30 * Math.log10(distance) - walls)
}

/** Лучшая точка для этого места: её номер и уровень. */
export function best(aps: readonly Point[], to: Point): { index: number; dbm: number } {
  return aps.map((ap, index) => ({ index, dbm: level(ap, to) })).reduce((top, next) => (next.dbm > top.dbm ? next : top))
}

export type Grade = 'great' | 'good' | 'weak' | 'bad'

export const grade = (dbm: number): Grade => (dbm >= -55 ? 'great' : dbm >= -67 ? 'good' : dbm >= -75 ? 'weak' : 'bad')

export const GRADE: Record<Grade, string> = {
  great: 'отлично',
  good: 'хватает и для звонка',
  weak: 'сайты откроются, звонок будет рваться',
  bad: 'мучение: то есть, то нет',
}

/** Точка внутри стены «не видела» бы её, поэтому сдвигаем на 20 см в ближнюю комнату. */
const beside = (value: number, line: number) => (Math.abs(value - line) >= 0.2 ? value : value < line ? line - 0.2 : line + 0.2)

/** Держит точку в пределах офиса и не даёт встать на стену. */
export function clamp(point: Point): Point {
  const x = beside(Math.min(SIZE.w - 0.4, Math.max(0.4, point.x)), JOINT.x)
  const y = Math.min(SIZE.h - 0.4, Math.max(0.4, point.y))
  return { x, y: x > JOINT.x ? beside(y, JOINT.y) : y }
}
