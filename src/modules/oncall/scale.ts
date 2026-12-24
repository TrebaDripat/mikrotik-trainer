import { termById } from '@/shared/glossary'
import { plural } from '@/shared/plural'
import { clockAt, clockMinute, dateAt, dayAt, isShare, type Point, type View } from './engine'
import type { Incident, Signal, SignalId } from './types'

/** Как называются графики, в чём они меряются и какие числа стоят у осей. */
interface SignalText {
  /** Короткое имя над маленьким графиком. */
  name: string
  /** Полное имя над раскрытым. */
  full: string
  /** Приписка после числа, если её нет в самом числе. */
  unit?: string
  /** Что это за число и что значит, когда оно меняется. */
  about: string
}

export const SIGNALS: Record<SignalId, SignalText> = {
  rps: {
    name: 'Запросы',
    full: 'Запросы в секунду',
    unit: 'в секунду',
    about: 'Сколько просьб приходит за секунду, коротко [[rps]]. Упало почти до нуля — люди не доходят до магазина. Выросло в разы — пришла толпа.',
  },
  errors: {
    name: 'Ошибки',
    full: 'Доля ошибок',
    about: 'Сколько ответов из ста кончились кодом 5xx: сломалось у магазина, а не у покупателя.',
  },
  p50: {
    name: 'Ответ p50',
    full: 'Время ответа, p50',
    about: 'Это 50-й [[percentile|перцентиль]]: половина ответов быстрее, половина дольше. Так живёт обычный покупатель.',
  },
  p95: {
    name: 'Ответ p95',
    full: 'Время ответа, p95',
    about: 'Это 95-й [[percentile|перцентиль]]: 95 ответов из ста быстрее, пять ждут дольше. Беда здесь видна раньше, чем на p50.',
  },
  cpu: {
    name: 'Процессор',
    full: 'Занятость процессора',
    about: 'Сколько процессорного времени занято. Упёрлось в 100 % — работа встаёт в очередь, и всё становится медленнее.',
  },
  memory: {
    name: 'Память',
    full: 'Занятая память',
    about: 'Сколько памяти занято из разрешённой. Дойдёт до предела — ядро убьёт программу, это и есть [[oom]].',
  },
  disk: {
    name: 'Диск',
    full: 'Занятое место на диске',
    about: 'Сколько места занято. На полном диске база не может записать даже один заказ.',
  },
  connections: {
    name: 'Соединения',
    full: 'Соединения с базой',
    about: 'Сколько открытых разговоров с базой. Мест мало: кто не успел занять, получает отказ.',
  },
  queue: {
    name: 'Очередь писем',
    full: 'Письма в очереди',
    about: 'Сколько писем ждут отправки. Растёт — их кладут быстрее, чем отправляют.',
  },
}

const number = (value: number, digits: number) => value.toLocaleString('ru-RU', { maximumFractionDigits: digits })

function written(id: SignalId, value: number, digits: number): string {
  if (isShare(id)) return `${number(value, digits)}\u00a0%`
  if (id !== 'p50' && id !== 'p95') return number(value, id === 'rps' ? digits : 0)
  return value >= 1000 ? `${number(value / 1000, digits)}\u00a0с` : `${number(value, 0)}\u00a0мс`
}

/** Число у оси и у границы: 2,5 с. */
export const tick = (id: SignalId, value: number) => written(id, value, 1)

/** Показание: крупные числа без дробей, точность им не нужна. */
export const amount = (id: SignalId, value: number) => written(id, value, (id === 'p50' || id === 'p95' ? value / 1000 : value) < 9.95 ? 1 : 0)

/** Числа у оси Y снизу вверх, последнее - потолок. Ноль есть всегда: без него дрожание похоже на беду. */
export function axisOf(signal: Signal, points: Point[]): number[] {
  const peak = Math.max(signal.limit ?? 0, ...points.map((point) => point.v))
  if (signal.id === 'errors') {
    const top = [1, 2, 5, 10, 20, 50].find((value) => value >= peak * 1.05) ?? 100
    return [0, top / 2, top]
  }
  if (isShare(signal.id)) return [0, 25, 50, 75, 100]
  const rough = Math.max(peak * 1.05, 4) / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((part) => part * power).find((value) => value >= rough && Number.isInteger(value))!
  return Array.from({ length: Math.ceil((peak * 1.05) / step) + 1 }, (_, index) => index * step)
}

const TIME_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 180, 240, 360, 720]

/** Минуты под осью времени: по круглым часам и не больше most штук. */
export function timeTicks(incident: Incident, { from, to }: View, most: number): number[] {
  const step = TIME_STEPS.find((minutes) => (to - from) / minutes <= most) ?? 1440 * Math.ceil((to - from) / 1440 / most)
  const start = clockMinute(incident, from)
  const first = Math.ceil(start / step) * step - start + from
  // Подпись у самого края наполовину вылезла бы за график.
  const margin = (to - from) * 0.04
  return Array.from({ length: most + 1 }, (_, index) => first + index * step).filter((t) => t >= from + margin && t <= to - margin)
}

/** Подпись под осью: часы, а если на графике несколько дней - число и месяц. */
export function timeLabel(incident: Incident, { from, to }: View, t: number): string {
  if (to - from <= 2880) return clockAt(incident, t)
  const date = dateAt(incident, t)
  return `${date.getUTCDate()}.${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

/** Число не отрывается от своей единицы в конце строки: 9 %, 80 ГБ, 40 мин. */
export const tied = (text: string) => text.replace(/(\d) (?=(?:%|[КМГ]Б|мс|с|мин|ч)(?![а-яё]))/gi, '$1\u00a0')

/** Текст без разметки: для тех, кто экран слушает. */
export const bare = (text: string) => text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, id: string, own?: string) => own ?? termById(id)?.word ?? id).replace(/`|\*\*/g, '')

/** «9 минут», «2 ч 5 мин». Стоит после «за» и «через». */
export function span(minutes: number): string {
  if (minutes < 120) return `${minutes}\u00a0${plural(minutes, 'минуту', 'минуты', 'минут')}`
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60]
  return `${hours}\u00a0ч${rest ? ` ${rest}\u00a0мин` : ''}`
}

/** Где эта минута относительно звонка. */
export function toCall({ alertAt }: Incident, t: number): string {
  if (t === alertAt) return 'в минуту звонка'
  return t < alertAt ? `за ${span(alertAt - t)} до звонка` : `через ${span(t - alertAt)} после звонка`
}

/** «вчера, » или «3 дня назад, »; для дня звонка пусто. */
export function dayWord(incident: Incident, t: number): string {
  const day = dayAt(incident, t)
  if (day === 0) return ''
  if (day === -1) return 'вчера, '
  return day > 0 ? 'завтра, ' : `${-day}\u00a0${plural(-day, 'день', 'дня', 'дней')} назад, `
}
