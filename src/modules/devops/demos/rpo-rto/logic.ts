/** Копии, авария и восстановление на одной ленте. Время - минуты от трёх часов ночи: тогда делают первую копию. */
const HOUR = 60
/** Длина ленты: сутки с копиями и ещё восемь часов, чтобы самое долгое восстановление поместилось. */
export const SPAN = 32 * HOUR
/** Заказов в минуту. Ночью их меньше, поэтому на экране стоит «до». */
const ORDERS = 12
/** Что обещали директору: потерять не больше часа, подняться не дольше чем за два. */
export const PROMISE = { lose: HOUR, lie: 2 * HOUR }

export const EVERY = [
  { id: 'day', label: 'Раз в сутки', minutes: 24 * HOUR },
  { id: 'six', label: 'Раз в 6 часов', minutes: 6 * HOUR },
  { id: 'hour', label: 'Раз в час', minutes: HOUR },
  { id: 'stream', label: 'Каждую минуту', minutes: 1 },
] as const
export type EveryId = (typeof EVERY)[number]['id']
const stepOf = (id: EveryId) => EVERY.find((every) => every.id === id)!.minutes

/** Падает всегда в половину часа: так не попасть ровно на копию. */
export const CRASHES: readonly number[] = Array.from({ length: 24 }, (_, hour) => hour * HOUR + 30)
/** Сколько поднимаемся из копии. */
export const BACK = [15, 30, 60, 120, 240, 480] as const

export interface Outcome {
  /** Когда сделана последняя уцелевшая копия. */
  copy: number
  /** Сколько минут работы не вернуть. */
  lost: number
  /** Сколько минут магазин лежал. */
  down: number
  lostOrders: number
  missedOrders: number
  /** Потеряли не больше обещанного, но упади всё перед самой копией, вышло бы больше. */
  lucky: boolean
}

export function outcomeOf(every: EveryId, crash: number, back: number): Outcome {
  const step = stepOf(every)
  const lost = Math.max(crash % step, 1)
  return { copy: crash - lost, lost, down: back, lostOrders: lost * ORDERS, missedOrders: back * ORDERS, lucky: lost <= PROMISE.lose && step > PROMISE.lose }
}

/** Когда делали копии до аварии. Поминутные не рисуем по одной: там сплошная линия. */
export function copiesOf(every: EveryId, crash: number): number[] {
  const step = stepOf(every)
  return step < HOUR ? [] : Array.from({ length: Math.floor(crash / step) + 1 }, (_, index) => index * step)
}

export function clock(minute: number): string {
  const day = (minute + 3 * HOUR) % (24 * HOUR)
  return `${String(Math.floor(day / HOUR)).padStart(2, '0')}:${String(day % HOUR).padStart(2, '0')}`
}
/** 870 -> «14 ч 30 мин». */
export const spanText = (minutes: number) => [minutes >= HOUR && `${Math.floor(minutes / HOUR)} ч`, minutes % HOUR > 0 && `${minutes % HOUR} мин`].filter(Boolean).join(' ')

export function told({ lost, down, lucky }: Outcome): string {
  const lieKept = down <= PROMISE.lie
  if (lucky) return `В этот раз повезло: копия была ${spanText(lost)} назад. Обещание считают по худшему случаю, когда падает перед самой копией. Подвинь аварию и посмотри.`
  if (lost > PROMISE.lose && !lieKept) return 'Нарушены оба обещания. Чинят их по-разному: потерю — частотой копий, долгий подъём — тренировкой и инструкцией.'
  if (lost > PROMISE.lose) return 'Всё, что было после последней копии, пропало: деньги списаны, а заказов в базе нет. Быстрый подъём их не вернёт, поможет только копия почаще.'
  if (!lieKept) return `Потеряли мало, зато поднимались ${spanText(down)}. Частота копий тут ни при чём: нужны инструкция и учения, на которых время засекали.`
  return 'Оба обещания выполнены, и в какой час ни упади, пропадёт не больше часа. Осталось проверить, что копия и правда поднимается.'
}
