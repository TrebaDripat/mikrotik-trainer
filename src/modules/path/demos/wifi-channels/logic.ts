/** Прикидка, сколько времени в эфире остаётся твоей точке. Это модель для глаз, а не измерение. */
export interface Band {
  low: number
  high: number
}

export interface Neighbour {
  name: string
  channel: number
  width: Width
  /** Какую долю времени сосед говорит, проценты. */
  busy: number
}

export type Width = 20 | 40 | 80

const overlap = (a: Band, b: Band) => Math.max(0, Math.min(a.high, b.high) - Math.max(a.low, b.low))

// ---------- 2,4 ГГц ----------

export const centre24 = (channel: number) => 2407 + channel * 5
/** Вторая половина полосы 40 МГц ложится выше, а у верхних каналов ниже: выше диапазон кончается. */
export const second24 = (channel: number) => (channel <= 7 ? channel + 4 : channel - 4)

export function band24(channel: number, width: Width): Band {
  const middle = centre24(channel)
  if (width === 20) return { low: middle - 10, high: middle + 10 }
  const other = centre24(second24(channel))
  return { low: Math.min(middle, other) - 10, high: Math.max(middle, other) + 10 }
}

export const NEIGHBOURS_24: readonly Neighbour[] = [
  { name: 'Сосед сверху', channel: 1, width: 20, busy: 35 },
  { name: 'Кафе', channel: 6, width: 20, busy: 45 },
  { name: 'Сосед за стеной', channel: 11, width: 20, busy: 15 },
]

export interface Hit {
  neighbour: Neighbour
  /** same - на одном канале, говорят по очереди. partly - каналы налезли, слышен шум вместо слов. */
  how: 'same' | 'partly'
  cost: number
}

export interface Result {
  hits: Hit[]
  /** Сколько эфира осталось, проценты. */
  left: number
}

const sum = (hits: Hit[]): Result => ({ hits, left: Math.max(2, Math.round(100 - hits.reduce((all, hit) => all + hit.cost, 0))) })

/** На одном канале сосед забирает своё время. На соседнем вредит сильнее: очередь не работает, посылки бьются и летят заново. */
export function air24(channel: number, width: Width): Result {
  const mine = band24(channel, width)
  const hits: Hit[] = []
  for (const neighbour of NEIGHBOURS_24) {
    const part = overlap(mine, band24(neighbour.channel, neighbour.width)) / 20
    if (part === 0) continue
    const same = neighbour.channel === channel || (width === 40 && neighbour.channel === second24(channel))
    hits.push({ neighbour, how: same ? 'same' : 'partly', cost: same ? neighbour.busy : neighbour.busy * (0.8 + 0.8 * part) })
  }
  return sum(hits)
}

// ---------- 5 ГГц ----------

/** Каналы 5 ГГц по 20 МГц: они не налезают друг на друга, широкая полоса склеивает соседние клетки. */
export const CELLS_5 = [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128] as const
export const isDfs = (channel: number) => channel >= 52 && channel <= 144

export function cells5(channel: number, width: Width): number[] {
  const size = width / 20
  const start = Math.floor(CELLS_5.indexOf(channel as (typeof CELLS_5)[number]) / size) * size
  return CELLS_5.slice(start, start + size)
}

export const NEIGHBOURS_5: readonly Neighbour[] = [
  { name: 'Сосед сверху', channel: 36, width: 80, busy: 30 },
  { name: 'Кафе', channel: 52, width: 40, busy: 25 },
  { name: 'Сосед за стеной', channel: 100, width: 40, busy: 10 },
]

export function air5(channel: number, width: Width): Result {
  const mine = cells5(channel, width)
  return sum(NEIGHBOURS_5.filter((neighbour) => cells5(neighbour.channel, neighbour.width).some((cell) => mine.includes(cell))).map((neighbour) => ({ neighbour, how: 'same', cost: neighbour.busy })))
}
