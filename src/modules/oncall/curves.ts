import type { World } from './types'

/**
 * Кривые, из которых собраны происшествия. Единицы одни на весь раздел: errors, cpu, memory, disk - проценты от 0 до 100,
 * p50 и p95 - миллисекунды, rps - запросы в секунду, connections и queue - штуки.
 * Случайности здесь нет: одна минута и одни и те же действия всегда дают одно число, дрожание добавляет движок.
 * Действие меняет только то, что после него: прошлое на графике не переписывается.
 */
export type Curve = (t: number, world: World) => number

/** Магазин в обычный день. От этих чисел отсчитывают все происшествия; orders - заказов в минуту. */
export const NORM = { rps: 40, errors: 0.1, p50: 45, p95: 180, cpu: 25, memory: 61, disk: 61, connections: 22, orders: 12 } as const
/** Черта, за которой плохо. У базы сто мест, три из них она бережёт для администратора. */
export const LIMIT = { errors: 5, p95: 1000, cpu: 90, memory: 90, disk: 90, connections: 97, queue: 100 } as const

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
/** Смесь двух чисел: 0 - первое, 1 - второе. */
export const mix = (first: number, second: number, share: number) => first + (second - first) * share

/** Минута, когда подействовало первое из названных действий. Ещё ни одно - бесконечность, и любое «после» тогда ложно. */
export const doneAt = (world: World, ...ids: string[]) => Math.min(...ids.map((id) => world.done[id] ?? Infinity))
/** К минуте t подействовало хотя бы одно. */
export const did = (t: number, world: World, ...ids: string[]) => t >= doneAt(world, ...ids)
/** Для строк журнала, которые появляются один раз, сразу после действия. */
export const rightAfter = (id: string, delay = 0) => (t: number, world: World) => during(t, doneAt(world, id) + delay, 1) === 1

/** 1 с минуты start и ещё minutes минут, в остальное время 0. */
export const during = (t: number, start: number, minutes: number) => (t >= start && t < start + minutes ? 1 : 0)
/** Ровный подъём от 0 до 1 за minutes минут. */
export const rise = (t: number, start: number, minutes: number) => clamp((t - start) / minutes, 0, 1)
/** Пила: растёт от low до high за period минут и срывается обратно. */
export const saw = (t: number, period: number, low: number, high: number) => mix(low, high, wrap(t, period) / period)
/** Остаток, который и до нуля идёт вперёд: за минуту до полуночи на часах 23:59, а не -1. */
export const wrap = (t: number, period: number) => ((t % period) + period) % period

/** Волна дня: 1 в четыре часа дня, 0,2 в четыре часа ночи. clock - который час в минуту at. */
export function dayWave(clock: string, at: number): (t: number) => number {
  const [hours = 0, minutes = 0] = clock.split(':').map(Number)
  const zero = hours * 60 + minutes - at
  return (t) => 0.6 + 0.4 * Math.cos(((zero + t - 16 * 60) / 1440) * 2 * Math.PI)
}

interface FollowOptions {
  /** С чего всё начинается в минуту 0. */
  start?: number
  /** За сколько минут проходит две трети пути вверх и вниз. */
  up?: number
  down?: number
  /** Минуты, когда цель меняется сама, без действия: кончилась перезагрузка, истёк срок. */
  turns?: number[]
}

/**
 * То, что меняется не мгновенно: рост к пределу и возврат после действия. Тянется к цели, быстро вначале и медленно в конце.
 * Между поворотами цель постоянна, поэтому число считается сразу и остаётся непрерывным при любом порядке действий.
 */
export function follow(t: number, world: World, target: (at: number) => number, { start = 0, up = 0.5, down = up, turns = [] }: FollowOptions = {}): number {
  if (t <= 0) return start
  let [level, from] = [start, 0]
  for (const to of [...stops(t, world, turns), t]) {
    const goal = target(from)
    level = goal + (level - goal) * Math.exp((from - to) / (goal > level ? up : down))
    from = to
  }
  return level
}

/** То, что копится или тает с постоянной скоростью: очередь, журнал на диске. Ниже low не опускается. */
export function pile(t: number, world: World, speed: (at: number) => number, { start = 0, low = 0, turns = [] }: { start?: number; low?: number; turns?: number[] } = {}): number {
  if (t <= 0) return start
  let [level, from] = [start, 0]
  for (const to of [...stops(t, world, turns), t]) {
    level = Math.max(low, level + speed(from) * (to - from))
    from = to
  }
  return level
}

/** Минуты по порядку, когда что-то менялось: действия и названные повороты. */
const stops = (t: number, world: World, turns: number[]) => [...Object.values(world.done), ...turns].filter((at): at is number => at !== undefined && at > 0 && at < t).sort((a, b) => a - b)
