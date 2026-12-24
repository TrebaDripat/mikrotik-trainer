import type { Dot, Flag, Paint, Picture, ServerDot } from './view'

/** Где что стоит, в пикселях. Ширину меток считаем сами: шрифт моноширинный, а мерить на экране значило бы дёрнуть картинку. */
export const DOT = 18
/** Полоса меток над кружком. */
const STRIP = 26
/** Строка подписи под кружком. */
export const LINE = 16
export const SERVER_HEIGHT = 40
const MIN_CELL = 78
const MAX_CELL = 136
const PAD = 6

const mono = (text: string) => [...text].length * 7.8
const HEAD_WIDTH = 108
const SWITCH_WIDTH = 120

export interface PlacedFlag extends Flag {
  x: number
  y: number
  width: number
  /** Рядом с меткой поместилась кнопка «Переключиться». */
  roomy: boolean
}
export interface PlacedDot extends Dot {
  x: number
  y: number
}
export interface Edge {
  key: string
  d: string
  paint: Paint
}
export interface Scene {
  width: number
  height: number
  /** Ширина столбца. */
  cell: number
  /** Строк в подписи коммита. */
  lines: number
  /** Дорожки из одних потерянных коммитов: когда тесно, они стоят без подписей. */
  bare: Set<number>
  dots: PlacedDot[]
  edges: Edge[]
  flags: PlacedFlag[]
  server: { dots: (ServerDot & { x: number })[]; edges: Edge[] } | null
}

const widthOf = (flag: Flag, roomy: boolean) => {
  if (flag.kind === 'head') return HEAD_WIDTH
  const name = Math.ceil(mono(flag.text)) + 16 + (flag.kind === 'branch' ? 0 : 18)
  return name + (flag.kind === 'branch' && !flag.current && roomy ? SWITCH_WIDTH : 0)
}

/** Метки одной дорожки: начинаются над своим кружком, а если справа тесно, отходят влево. Идём с правого края. */
function placeFlags(dots: PlacedDot[], width: number): PlacedFlag[] {
  const placed: PlacedFlag[] = []
  let limit = width
  for (const dot of [...dots].sort((a, b) => b.x - a.x)) {
    if (dot.flags.length === 0) continue
    const total = (roomy: boolean) => dot.flags.reduce((sum, flag) => sum + widthOf(flag, roomy) + 4, -4)
    // Кнопку прячем, если с ней метки не помещаются от начала дорожки.
    const roomy = Math.min(dot.x, limit - total(true)) >= 0
    let x = Math.max(0, Math.min(dot.x, limit - total(roomy)))
    limit = x - 6
    for (const flag of dot.flags) {
      const size = widthOf(flag, roomy)
      placed.push({ ...flag, x, y: dot.y - STRIP + 1, width: size, roomy })
      x += size + 4
    }
  }
  return placed
}

/** Линия к родителю. Ветка отходит в первом же столбце, а в слияние приходит в последнем. Поворот крутой и в конце столбца: так он не задевает подпись под кружком. */
function line(from: { x: number; y: number }, to: { x: number; y: number }, cell: number, joins: boolean): string {
  const [x1, y1, x2, y2] = [from.x + DOT / 2, from.y + DOT / 2, to.x + DOT / 2, to.y + DOT / 2]
  // Одинаковое число точек у любой линии: иначе она прыгнет, а не переедет.
  const step = Math.min(cell, x2 - x1)
  const b = joins ? x2 : x1 + step
  const a = b - step * 0.42
  const mid = (a + b) / 2
  return `M ${x1} ${y1} L ${a} ${y1} C ${mid} ${y1} ${mid} ${y2} ${b} ${y2} L ${x2} ${y2}`
}

export function placeScene(picture: Picture, available: number): Scene {
  const columns = Math.max(1, picture.columns)
  const cell = Math.floor(Math.min(MAX_CELL, Math.max(MIN_CELL, (available - PAD) / columns)))
  const width = Math.max(available, columns * cell + PAD)
  // Одной дорожке высоты хватает на две строки подписи.
  const lines = picture.lanes <= 1 ? 2 : 1
  const xOf = (column: number) => PAD + column * cell
  const bare = new Set(Array.from({ length: picture.lanes }, (_, lane) => lane).filter((lane) => picture.lanes > 2 && picture.dots.every((dot) => dot.lane !== lane || dot.lost)))

  const tops: number[] = []
  let height = 0
  for (let lane = 0; lane < Math.max(1, picture.lanes); lane++) {
    const flagged = picture.dots.some((dot) => dot.lane === lane && dot.flags.length > 0)
    height += flagged ? STRIP : 4
    tops.push(height)
    height += DOT + (bare.has(lane) ? 4 : 2 + lines * LINE + 2)
  }

  const dots = picture.dots.map((dot): PlacedDot => ({ ...dot, x: xOf(dot.column), y: tops[dot.lane] ?? 0 }))
  const byId = new Map(dots.map((dot) => [dot.commit.id, dot]))
  const edges = dots.flatMap((dot) =>
    dot.commit.parents.flatMap((id, index) => {
      const parent = byId.get(id)
      if (!parent) return []
      const joins = index > 0
      return [{ key: `${id}-${dot.commit.id}`, d: line(parent, dot, cell, joins), paint: dot.lost ? ('pale' as const) : joins ? parent.paint : dot.paint }]
    }),
  )
  const lanes = new Map<number, PlacedDot[]>()
  for (const dot of dots) lanes.set(dot.lane, [...(lanes.get(dot.lane) ?? []), dot])
  return {
    width,
    height,
    cell,
    lines,
    bare,
    dots,
    edges,
    flags: [...lanes.values()].flatMap((lane) => placeFlags(lane, width)),
    server: picture.server && placeServer(picture.server.dots, xOf),
  }
}

/** Сервер в одну строку. Родитель стоит рядом - прямая, через кого-то - дуга. */
function placeServer(list: ServerDot[], xOf: (column: number) => number): Scene['server'] {
  const dots = list.map((dot) => ({ ...dot, x: xOf(dot.column) }))
  const byId = new Map(dots.map((dot) => [dot.commit.id, dot]))
  const busy = new Set(dots.map((dot) => dot.column))
  const y = DOT / 2 + 3
  const edges = dots.flatMap((dot) =>
    dot.commit.parents.flatMap((id): Edge[] => {
      const parent = byId.get(id)
      if (!parent) return []
      const between = Array.from({ length: Math.max(0, dot.column - parent.column - 1) }, (_, index) => parent.column + 1 + index).some((column) => busy.has(column))
      const [x1, x2] = [parent.x + DOT / 2, dot.x + DOT / 2]
      return [{ key: `${id}-${dot.commit.id}`, d: `M ${x1} ${y} Q ${(x1 + x2) / 2} ${between ? y + 26 : y} ${x2} ${y}`, paint: 'wan' }]
    }),
  )
  return { dots, edges }
}
