import { plural } from '@/shared/plural'

/** Сто ответов api подряд: почти все быстрые, несколько можно сделать медленными и посмотреть, какое число это заметит. */
const COUNT = 100
/** Запросов в секунду у магазина в обычный день. */
const RPS = 40
/** Обычное время ответа, мс: все значения от 72 до 171 по одному разу, вперемешку. */
const USUAL = Array.from({ length: COUNT }, (_, index) => 72 + ((index * 37) % COUNT))
/** Каким по счёту ответам не везёт. Первые стоят справа, чтобы не попасть под подпись среднего. */
const UNLUCKY = [46, 92, 71, 58, 83, 39, 64, 98, 52, 77, 33, 88, 25, 68, 14, 95, 42, 20, 7, 61]

export const SLOW_STEPS: readonly number[] = Array.from({ length: UNLUCKY.length + 1 }, (_, count) => count)
/** Сколько ждёт тот, кому не повезло, мс. */
export const WAITS = [1000, 4000, 10_000] as const

export interface Reply {
  time: number
  slow: boolean
  /** Место в строю по росту, с нуля. */
  place: number
}

export function repliesOf(slow: number, wait: number): Reply[] {
  const unlucky = new Set(UNLUCKY.slice(0, slow))
  const times = USUAL.map((time, index) => (unlucky.has(index) ? wait : time))
  const row = times.map((_, index) => index).sort((a, b) => times[a]! - times[b]! || a - b)
  return times.map((time, index) => ({ time, slow: unlucky.has(index), place: row.indexOf(index) }))
}

/** Построить по росту и взять того, на кого указывает перцентиль: p95 из ста ответов - девяносто пятый. */
export const percentile = (times: readonly number[], p: number) => times.toSorted((a, b) => a - b)[Math.ceil((times.length * p) / 100) - 1]!

export interface Stats {
  average: number
  p50: number
  p95: number
  p99: number
}
export function statsOf(slow: number, wait: number): Stats {
  const times = repliesOf(slow, wait).map((reply) => reply.time)
  return { average: times.reduce((sum, time) => sum + time, 0) / times.length, p50: percentile(times, 50), p95: percentile(times, 95), p99: percentile(times, 99) }
}

export const timeText = (ms: number) => (ms < 1000 ? `${Math.round(ms)} мс` : `${(ms / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} с`)

/** Сколько раз в минуту кто-то в магазине ждёт долго. */
export const perMinute = (slow: number) => (slow * RPS * 60) / COUNT

export function told(slow: number, wait: number): string {
  if (slow === 0) return 'Все сто ответов похожи друг на друга, и среднее говорит правду. Сделай пару ответов медленными.'
  if (slow === 1) return `Один человек из ста ждал ${timeText(wait)}. Его не видит даже p99: он смотрит на девяносто девятого, а этот стоит сотым. Одиночек ищут по самому долгому ответу.`
  const before = statsOf(0, wait).average
  const { average } = statsOf(slow, wait)
  const who = slow <= 5 ? `p99 показывает ${timeText(wait)}, хотя p95 ещё спокоен.` : `Теперь и p95 показывает ${timeText(wait)}: не повезло больше чем пяти из ста.`
  const middle = average < 2 * before ? `Среднее сдвинулось со ${Math.round(before)} до ${timeText(average)}, на графике это едва заметно.` : `Среднее показывает ${timeText(average)}, но столько не ждал никто: одним хватило десятой доли секунды, другим понадобилось ${timeText(wait)}.`
  const times = perMinute(slow)
  return `${middle} ${who} При ${RPS} запросах в секунду так ждут ${times} ${plural(times, 'раз', 'раза', 'раз')} в минуту.`
}
