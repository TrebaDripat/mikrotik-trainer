/** Канал в интернет, Мбит/с. */
export const CHANNEL = 50
/** Разговору хватает десятой доли мегабита: ему важна не ширина, а ожидание. */
export const CALL = 0.1
/** Ожидание в пустом канале, мс. */
export const CALM = 20
/** Ожидание, когда очередь к каналу забита до отказа. */
const STUCK = 320
/** Дольше собеседники начинают перебивать друг друга. */
export const BEARABLE = 150

export type Mode = 'free' | 'limited'

export interface Load {
  /** Сколько достаётся тому, кто качает. */
  download: number
  /** Канал занят целиком, лишнее стоит в общей очереди. */
  full: boolean
  /** К какой задержке звонка всё придёт, мс. */
  delay: number
}

/** Скачивание забирает всё, что дают: либо весь остаток канала, либо свой предел. */
export function loadOf(mode: Mode, limit: number): Load {
  const wants = mode === 'free' ? Infinity : limit
  const room = CHANNEL - CALL
  const full = wants >= room
  return { download: full ? room : wants, full, delay: full ? STUCK : CALM }
}

/** Очередь растёт и рассасывается не мгновенно: каждый шаг проходит четверть пути. */
export function nextDelay(now: number, goal: number): number {
  const next = now + (goal - now) / 4
  return Math.abs(goal - next) < 2 ? goal : next
}

/** Как задержка дошла от одного значения до другого. */
export function climb(from: number, goal: number): number[] {
  const line = [from]
  while (line.at(-1) !== goal) line.push(nextDelay(line.at(-1)!, goal))
  return line
}
