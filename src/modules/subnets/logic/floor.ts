import { DEVICE_IDS, relation, roomOf, type DeviceId, type Octets, type Room } from './rooms'

/**
 * План этажа: 16 на 16 плиток, одна плитка - один адрес.
 * Биты последнего числа делят этаж по очереди: старший - лево или право, следующий - верх или низ и так далее.
 * Поэтому каждая новая стена делит комнату ровно пополам, а устройство с прежним адресом стоит где стояло.
 */
export const TILES = 16

export interface Point {
  x: number
  y: number
}
export interface Rect extends Point {
  w: number
  h: number
}
export interface Size {
  width: number
  height: number
}

export function tileOf(octet: number): Point {
  let x = 0
  let y = 0
  for (let bit = 7; bit > 0; bit -= 2) {
    x = x * 2 + (Math.floor(octet / 2 ** bit) % 2)
    y = y * 2 + (Math.floor(octet / 2 ** (bit - 1)) % 2)
  }
  return { x, y }
}

/** Место комнаты на этаже, в плитках. */
export function tilesOf(room: Room): Rect {
  const splits = room.prefix - 24
  return { ...tileOf(room.network), w: TILES / 2 ** Math.ceil(splits / 2), h: TILES / 2 ** Math.floor(splits / 2) }
}

export interface Wall {
  id: string
  axis: 'x' | 'y'
  /** Положение в плитках. */
  at: number
  /** При какой маске стена появилась: чем раньше, тем она толще. */
  born: number
}

export function wallsOf(prefix: number): Wall[] {
  const walls: Wall[] = []
  for (let born = 25; born <= prefix; born++) {
    const splits = born - 24
    const axis = splits % 2 === 1 ? 'x' : 'y'
    const step = TILES / 2 ** Math.ceil(splits / 2)
    for (let at = step; at < TILES; at += step * 2) walls.push({ id: `${axis}${at}`, axis, at, born })
  }
  return walls
}

/** Фишка устройства: со словом и числом, только с числом, только со значком. */
export type TokenMode = 'full' | 'chip' | 'dot'
export const TOKEN: Record<TokenMode, { w: number; h: number; gap: number }> = {
  full: { w: 124, h: 42, gap: 14 },
  chip: { w: 62, h: 24, gap: 2 },
  dot: { w: 26, h: 26, gap: 2 },
}

/** Углы комнаты, которые фишки не закрывают: табличка слева вверху и громкоговоритель справа внизу. */
const PLATE = { w: 38, h: 22 }
const EDGE = 3

/** В узких комнатах (телефон, /30) на табличку нет места. */
export const hasPlate = (roomWidth: number): boolean => roomWidth >= PLATE.w + TOKEN.dot.w + 4
/** У громкоговорителя подписан адрес только там, где подпись никому не мешает. */
export const hasSpeakerNumber = (roomWidth: number): boolean => roomWidth >= 300

export interface Placement {
  mode: TokenMode
  at: Record<DeviceId, Point>
}

const between = (value: number, min: number, max: number) => (min > max ? (min + max) / 2 : Math.min(max, Math.max(min, value)))

function rectOf(room: Room, size: Size): Rect {
  const tiles = tilesOf(room)
  const px = size.width / TILES
  const py = size.height / TILES
  return { x: tiles.x * px, y: tiles.y * py, w: tiles.w * px, h: tiles.h * py }
}

/** Раздвигает соседей, чтобы фишки не лежали друг на друге, но не выпускает их из комнаты. */
function settle(octets: Octets, prefix: number, size: Size, mode: TokenMode, prefer: 'near' | 'x' | 'y') {
  const { w, h, gap } = TOKEN[mode]
  const rooms = DEVICE_IDS.map((id) => roomOf(octets[id], prefix))
  const rects = rooms.map((room) => rectOf(room, size))
  const spots = DEVICE_IDS.map((id) => {
    const tile = tileOf(octets[id])
    return { x: ((tile.x + 0.5) * size.width) / TILES, y: ((tile.y + 0.5) * size.height) / TILES }
  })
  const keepInside = (i: number) => {
    const rect = rects[i]!
    const spot = spots[i]!
    spot.x = between(spot.x, rect.x + w / 2 + EDGE, rect.x + rect.w - w / 2 - EDGE)
    spot.y = between(spot.y, rect.y + h / 2 + EDGE, rect.y + rect.h - h / 2 - EDGE)
  }
  /** На сколько отодвинуть i от прямоугольника с центром from; null - не касаются. */
  const shift = (i: number, from: Point, spanX: number, spanY: number, tie: number): Point | null => {
    const dx = spots[i]!.x - from.x
    const dy = spots[i]!.y - from.y
    const overX = spanX - Math.abs(dx)
    const overY = spanY - Math.abs(dy)
    if (overX <= 0.01 || overY <= 0.01) return null
    const alongX = prefer === 'near' ? overX < overY : prefer === 'x'
    return alongX ? { x: Math.sign(dx || tie) * overX, y: 0 } : { x: 0, y: Math.sign(dy || tie) * overY }
  }

  spots.forEach((_, i) => keepInside(i))
  let clean = false
  for (let round = 0; round < 80 && !clean; round++) {
    clean = rects.every((rect) => rect.w >= w + 2 * EDGE && rect.h >= h + 2 * EDGE)
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        if (rooms[i]!.index !== rooms[j]!.index) continue
        // Кто выше на плане, тот и остаётся выше: порядок берём из плиток, а не из уже сдвинутых мест.
        const tie = tileOf(octets[DEVICE_IDS[j]!]).y >= tileOf(octets[DEVICE_IDS[i]!]).y ? 1 : -1
        const move = shift(j, spots[i]!, w + gap, h + gap, tie)
        if (!move) continue
        clean = false
        spots[i] = { x: spots[i]!.x - move.x / 2, y: spots[i]!.y - move.y / 2 }
        spots[j] = { x: spots[j]!.x + move.x / 2, y: spots[j]!.y + move.y / 2 }
        keepInside(i)
        keepInside(j)
      }
      const rect = rects[i]!
      const room = rooms[i]!
      const octet = octets[DEVICE_IDS[i]!]
      if (!hasPlate(rect.w) || octet === room.network || octet === room.broadcast) continue
      const speaker = { w: hasSpeakerNumber(rect.w) ? 62 : 24, h: PLATE.h }
      const corners = [
        { x: rect.x + PLATE.w / 2, y: rect.y + PLATE.h / 2, ...PLATE },
        { x: rect.x + rect.w - speaker.w / 2, y: rect.y + rect.h - speaker.h / 2, ...speaker },
      ]
      for (const corner of corners) {
        const move = shift(i, corner, (w + corner.w) / 2 + 2, (h + corner.h) / 2 + 2, 1)
        if (!move) continue
        clean = false
        spots[i] = { x: spots[i]!.x + move.x, y: spots[i]!.y + move.y }
        keepInside(i)
      }
    }
  }
  return { clean, at: Object.fromEntries(DEVICE_IDS.map((id, i) => [id, spots[i]!])) as Record<DeviceId, Point> }
}

/** Самая крупная фишка, с которой все помещаются в своих комнатах, и место каждой в пикселях. */
export function placeDevices(octets: Octets, prefix: number, size: Size): Placement {
  for (const mode of ['full', 'chip', 'dot'] as const) {
    for (const prefer of ['near', 'y', 'x'] as const) {
      const { clean, at } = settle(octets, prefix, size, mode, prefer)
      if (clean) return { mode, at }
    }
  }
  return { mode: 'dot', at: settle(octets, prefix, size, 'dot', 'near').at }
}

export interface Sight {
  to: DeviceId
  /** Взгляд дошёл до устройства; иначе end - точка на стене. */
  reaches: boolean
  end: Point
}

/** Взгляд из одного устройства на остальные: до соседа по комнате доходит, в чужую комнату упирается в стену. */
export function sightLines(viewer: DeviceId, octets: Octets, prefix: number, size: Size, at: Placement['at']): Sight[] {
  const from = at[viewer]
  const rect = rectOf(roomOf(octets[viewer], prefix), size)
  return DEVICE_IDS.flatMap((to): Sight[] => {
    const link = relation(viewer, to, octets, prefix)
    if (link === 'direct') return [{ to, reaches: true, end: at[to] }]
    if (link !== 'wall') return []
    const dx = at[to].x - from.x
    const dy = at[to].y - from.y
    const toWallX = dx === 0 ? Infinity : ((dx > 0 ? rect.x + rect.w : rect.x) - from.x) / dx
    const toWallY = dy === 0 ? Infinity : ((dy > 0 ? rect.y + rect.h : rect.y) - from.y) / dy
    const part = Math.min(toWallX, toWallY, 1)
    return [{ to, reaches: false, end: { x: from.x + dx * part, y: from.y + dy * part } }]
  })
}
