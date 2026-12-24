import { plural } from '@/shared/plural'
import { randomFrom } from '@/shared/random'

/** Одна ночь магазина, с полуночи до четырёх утра: сколько ответов api из ста были с ошибкой, минута за минутой. */
export const MINUTES = 240
/** Верхний край графика, процентов. */
export const TOP = 15

export const THRESHOLDS = [1, 2, 3, 4, 5, 7, 10, 15] as const
/** Выдержка, минут: в правиле это строка for. */
export const HOLDS = [0, 1, 2, 3, 5, 10, 15, 30] as const

export interface Trouble {
  from: number
  to: number
  text: string
}
/** Настоящие беды: людям плохо, и само это не проходит. */
export const TROUBLES: readonly Trouble[] = [
  { from: 140, to: 167, text: 'ошибка у каждого 25-го' },
  { from: 195, to: 226, text: 'ошибка у каждого 8-го' },
]

function makeNight(): number[] {
  const random = randomFrom(3)
  const between = (low: number, high: number) => low + random() * (high - low)
  const night = Array.from({ length: MINUTES }, () => between(0.2, 0.8))
  const put = (at: number, ...values: number[]) => values.forEach((value, index) => (night[at + index] = value))
  for (const minute of [9, 47, 58, 92, 107, 133, 176, 187, 233]) put(minute, between(1.1, 1.7))
  // Всплески, которые проходят сами: моргнула сеть, перезапустилась копия api, в два часа снимали копию базы.
  put(31, 6.2)
  put(72, 3.4, 4.6, 3.2)
  put(120, 7.1, 9.2, 8.4, 5.3)
  put(181, 4.2)
  for (let minute = 140; minute <= 167; minute++) put(minute, between(3.3, 4.7))
  for (let minute = 195; minute <= 226; minute++) put(minute, between(11.6, 13.8))
  put(195, 6.4, 10.3)
  put(225, 8.1, 5.2)
  return night
}
export const NIGHT: readonly number[] = makeNight()

export type State = 'quiet' | 'pending' | 'firing'

/** Так считает Prometheus: раз в минуту проверяет условие и ждёт, чтобы оно держалось без перерыва. calls - минуты звонков. */
export function listen(threshold: number, hold: number): { states: State[]; calls: number[] } {
  const calls: number[] = []
  let since: number | null = null
  const states = NIGHT.map((value, minute): State => {
    if (value <= threshold) {
      since = null
      return 'quiet'
    }
    since ??= minute
    if (minute - since < hold) return 'pending'
    if (minute - since === hold) calls.push(minute)
    return 'firing'
  })
  return { states, calls }
}

export interface Run {
  state: State
  from: number
  length: number
}
/** Одинаковые минуты подряд слиты в одну полоску. */
export function runsOf(states: readonly State[]): Run[] {
  const runs: Run[] = []
  states.forEach((state, minute) => {
    const last = runs.at(-1)
    if (last?.state === state) last.length++
    else runs.push({ state, from: minute, length: 1 })
  })
  return runs
}

export const inTrouble = (minute: number) => TROUBLES.some(({ from, to }) => minute >= from && minute <= to)

export interface Report {
  /** Сколько раз разбудили зря. */
  inVain: number
  /** Через сколько минут позвонили о каждой беде; null - не позвонили. */
  late: (number | null)[]
}
export function reportOf(calls: readonly number[]): Report {
  return {
    inVain: calls.filter((minute) => !inTrouble(minute)).length,
    late: TROUBLES.map(({ from, to }) => {
      const first = calls.find((minute) => minute >= from && minute <= to)
      return first === undefined ? null : first - from
    }),
  }
}

export const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
export const minutes = (count: number) => `${count} ${plural(count, 'минуту', 'минуты', 'минут')}`

const ON_THE_LINE = 'Порог стоит прямо на линии: условие то верно, то нет, и отсчёт выдержки каждый раз начинается заново.'

/** Что вышло из такого порога и такой выдержки. */
export function told(threshold: number, hold: number, { inVain, late }: Report): string {
  const missed = late.filter((delay) => delay === null).length
  if (missed === late.length) return 'Ночь тихая, только беды никуда не делись. О них напишут покупатели, и не сразу.'
  if (inVain > 4) return `Зря разбудили ${inVain} ${plural(inVain, 'раз', 'раза', 'раз')}. После третьей такой ночи телефон выключают, и настоящую беду не услышит никто.`
  if (inVain > 0 && missed > 0) return 'Хуже некуда: будят из-за мелочи, а долгую беду пропускают. Всплеск высокий, но короткий, беда низкая, но длинная.'
  if (inVain > 0) return 'Обе беды пойманы, но всплески будят зря: они проходят раньше, чем успеешь открыть ноутбук. Пусть условие продержится подольше.'
  if (missed > 0 && threshold > 4) return 'Зря не будят, зато первую беду правило проспало: порог стоит выше неё. Для покупателя, у которого не прошёл заказ, это не мелочь.'
  if (missed > 0 && threshold === 4) return `${ON_THE_LINE} Первую беду так и не заметили.`
  if (missed > 0) return 'Выдержка длиннее самой беды: она кончилась раньше, чем телефон собрался звонить.'
  const latest = Math.max(...late.map((delay) => delay ?? 0))
  if (latest > hold + 2) return `${ON_THE_LINE} Звонок о первой беде опоздал на ${minutes(latest)}.`
  if (latest >= 10) return `Лишних звонков нет, но и нужный пришёл через ${minutes(latest)}. За это время покупатели напишут раньше телефона.`
  return `Так и ставят: порог выше обычного шума, выдержка длиннее обычного всплеска. Обе беды пойманы через ${minutes(latest)}, и ни одного звонка зря.`
}
