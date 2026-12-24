import { plural } from '@/shared/plural'

/** Пять полей cron: разобрать, сказать словами и найти ближайшие запуски. Правила те же, что у cron в Ubuntu. */
export interface FieldInfo {
  id: 'minute' | 'hour' | 'day' | 'month' | 'weekday'
  title: string
  min: number
  max: number
  /** Что ответит crontab, если в поле ошибка. */
  bad: string
  hint: string
  names?: readonly string[]
}
export const FIELDS: readonly FieldInfo[] = [
  { id: 'minute', title: 'минута', min: 0, max: 59, bad: 'bad minute', hint: 'Минуты бывают от 0 до 59.' },
  { id: 'hour', title: 'час', min: 0, max: 23, bad: 'bad hour', hint: 'Часы бывают от 0 до 23.' },
  { id: 'day', title: 'день', min: 1, max: 31, bad: 'bad day-of-month', hint: 'Дни бывают от 1 до 31.' },
  { id: 'month', title: 'месяц', min: 1, max: 12, bad: 'bad month', hint: 'Месяцы бывают от 1 до 12.', names: ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] },
  { id: 'weekday', title: 'день недели', min: 0, max: 7, bad: 'bad day-of-week', hint: 'Дни недели от 0 до 7: 1 — понедельник, 0 и 7 — воскресенье.', names: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] },
]

export interface Field {
  /** Начинается со звёздочки: от этого зависит, как складываются день месяца и день недели. */
  star: boolean
  values: number[]
}
export type Schedule = Record<FieldInfo['id'], Field>
/** said - почему так писать нельзя и как надо. */
export type Parsed = { ok: true; schedule: Schedule } | { ok: false; field: FieldInfo; said: string }

/** Поле, а если записано неверно - объяснение. Ответ crontab называем только там, где он известен точно. */
function parseField(text: string, { min, max, names, bad, hint }: FieldInfo): Field | string {
  if (text === '') return 'Пустым поле не оставляют: остальные сдвинутся на его место. Подходит любое значение — поставь `*`.'
  const refused = `Сохранить расписание не даст, ответит \`${bad}\`. ${hint}`
  const one = (word: string) => {
    const named = names?.indexOf(word.toLowerCase()) ?? -1
    // Месяцы считают с единицы, дни недели с нуля: оба раза это min.
    return named >= 0 ? named + min : /^\d+$/.test(word) ? Number(word) : NaN
  }
  const values = new Set<number>()
  for (const part of text.split(',')) {
    const match = /^(?:(\*)|(\w+)(?:-(\w+))?)(?:\/(\d+))?$/.exec(part)
    if (!match) return refused
    const [, star, from = '', to, step] = match
    const [first, last, by] = [star ? min : one(from), star ? max : one(to ?? from), step === undefined ? 1 : Number(step)]
    if (![first, last].every((value) => value >= min && value <= max)) return refused
    if (step !== undefined && !star && to === undefined) return `Шаг ставят после звёздочки или промежутка: \`${from}-${max}/${step}\`. Короткую запись \`${part}\` разные программы понимают по-разному.`
    if (first > last) return `Промежуток идёт только вперёд. Через край его пишут двумя кусками: \`${from}-${max},${min}-${to}\`.`
    if (by === 0) return 'Нулевого шага не бывает: самый маленький — единица.'
    for (let value = first; value <= last; value += by) values.add(value)
  }
  return { star: text.startsWith('*'), values: [...values].sort((a, b) => a - b) }
}

export function parse(fields: readonly string[]): Parsed {
  const schedule: Partial<Schedule> = {}
  for (const [index, info] of FIELDS.entries()) {
    const field = parseField(fields[index] ?? '', info)
    if (typeof field === 'string') return { ok: false, field: info, said: field }
    schedule[info.id] = info.id === 'weekday' ? { ...field, values: [...new Set(field.values.map((day) => day % 7))].sort((a, b) => a - b) } : field
  }
  return { ok: true, schedule: schedule as Schedule }
}

// ---------- ближайшие запуски ----------

const DAY = 86_400_000
/** Дальше искать нет смысла: 29 февраля случается раз в четыре года. */
const HORIZON = 366 * 8

/** Заданы и день месяца, и день недели: cron хватает любого из двух. */
export const eitherDay = ({ day, weekday }: Schedule) => !day.star && !weekday.star

export function nextRuns(schedule: Schedule, from: number, count: number): number[] {
  const { minute, hour, day, month, weekday } = schedule
  const runs: number[] = []
  const today = Math.floor(from / DAY) * DAY
  for (let ahead = 0; ahead < HORIZON; ahead++) {
    const start = today + ahead * DAY
    const date = new Date(start)
    if (!month.values.includes(date.getUTCMonth() + 1)) continue
    const [byDay, byWeekday] = [day.values.includes(date.getUTCDate()), weekday.values.includes(date.getUTCDay())]
    if (eitherDay(schedule) ? !byDay && !byWeekday : !byDay || !byWeekday) continue
    for (const h of hour.values)
      for (const m of minute.values) {
        const at = start + (h * 60 + m) * 60_000
        if (at > from) runs.push(at)
        if (runs.length === count) return runs
      }
  }
  return runs
}

const two = (value: number) => String(value).padStart(2, '0')
const WEEKDAY = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
const MONTHS_OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
const MONTHS_IN = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре']
const ON_DAY = ['воскресеньям', 'понедельникам', 'вторникам', 'средам', 'четвергам', 'пятницам', 'субботам']

/** «ср, 17 марта» и «03:00». Чужой год называем: 29 февраля бывает не скоро. */
export function stamp(at: number, now: number): { day: string; time: string } {
  const date = new Date(at)
  const year = date.getUTCFullYear()
  return { day: `${WEEKDAY[date.getUTCDay()]}, ${date.getUTCDate()} ${MONTHS_OF[date.getUTCMonth()]}${year === new Date(now).getUTCFullYear() ? '' : ` ${year}`}`, time: `${two(date.getUTCHours())}:${two(date.getUTCMinutes())}` }
}

// ---------- словами ----------

const and = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} и ${words.at(-1)}`)

/** Подряд идущие числа: 1, 2, 3, 7 → [1, 3], [7, 7]. */
function groups(values: number[]): [number, number][] {
  const list: [number, number][] = []
  for (const value of values) {
    const last = list.at(-1)
    if (last && last[1] === value - 1) last[1] = value
    else list.push([value, value])
  }
  return list
}
/** Ровный шаг через всё поле: 0, 5, 10 … 55 → 5. Неровный (0, 7 … 56) шагом не считается. */
function evenStep(values: number[], size: number): number | null {
  const step = size / values.length
  return values.length > 1 && Number.isInteger(step) && values.every((value, index) => value === index * step) ? step : null
}

function timeWords({ minute, hour }: Schedule): string {
  const hours = groups(hour.values)
  const allDay = hour.values.length === 24
  const [first = 0, last = 0] = [minute.values[0], minute.values.at(-1)]
  const spans = hours.map(([from, to]) => `с ${two(from)}:${two(first)} до ${two(to)}:${two(last)}`)
  const step = evenStep(minute.values, 60)
  if (step !== null && (allDay || spans.length <= 3)) return `${step === 1 ? 'каждую минуту' : `каждые ${step} ${plural(step, 'минуту', 'минуты', 'минут')}`}${allDay ? '' : ` ${and(spans)}`}`
  const times = hour.values.length * minute.values.length
  if (times <= 6) return `в ${and(hour.values.flatMap((h) => minute.values.map((m) => `${two(h)}:${two(m)}`)))}`
  if (minute.values.length === 1 && (allDay || hours.length === 1)) return allDay ? (first === 0 ? 'в начале каждого часа' : `на ${first}-й минуте каждого часа`) : `каждый час ${spans[0]}`
  const some = minute.values.length > 8 ? `${minute.values.slice(0, 3).join(', ')} … ${last}` : and(minute.values.map(String))
  return `на минутах ${some} ${allDay ? 'каждого часа' : `в часы ${hours.map(([from, to]) => (from === to ? from : `${from}–${to}`)).join(', ')}`}`
}

const weekdayWords = (days: number[]) => (days.join() === '1,2,3,4,5' ? 'по будням' : days.join() === '0,6' ? 'по выходным' : `по ${and([...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((day) => ON_DAY[day]!))}`)
const dayWords = (days: number[]) => {
  const list = groups(days)
  if (list.length === 1 && days.length > 2) return `с ${days[0]}-го по ${days.at(-1)}-е число`
  return days.length > 6 ? `${days.slice(0, 3).map((day) => `${day}-го`).join(', ')} … ${days.at(-1)}-го числа` : `${and(days.map((day) => `${day}-го`))} числа`
}

/** «По будням в 09:00», «1-го числа каждого месяца в 00:00». */
export function words(schedule: Schedule): string {
  const { hour, day, month, weekday } = schedule
  const [anyDay, anyWeekday, anyMonth] = [day.values.length === 31, weekday.values.length === 7, month.values.length === 12]
  const time = timeWords(schedule)
  const months = and(month.values.map((value) => MONTHS_IN[value - 1]!))
  const only = anyMonth ? '' : `, только в ${months}`
  let when: string
  if (anyDay && anyWeekday) when = hour.values.length === 24 ? '' : 'каждый день '
  else if (eitherDay(schedule) && !anyDay && !anyWeekday) when = `${dayWords(day.values)} и ещё ${weekdayWords(weekday.values)} `
  // День недели «любой», записанный числами, делает «или» пустым: подойдёт каждый день.
  else if (eitherDay(schedule)) when = 'каждый день '
  else if (anyDay) when = `${weekdayWords(weekday.values)} `
  else if (anyWeekday) when = `${dayWords(day.values)} ${anyMonth ? 'каждого месяца' : and(month.values.map((value) => MONTHS_OF[value - 1]!))} `
  else when = `${weekdayWords(weekday.values)}, но только ${dayWords(day.values)} `
  const text = `${when}${time}${anyWeekday && !anyDay && !eitherDay(schedule) ? '' : only}`
  return text[0]!.toUpperCase() + text.slice(1)
}

/** Сколько дней бывает в месяце, самое большее. */
const LONGEST = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/** На что здесь обратить внимание. */
export function remark(schedule: Schedule, runs: number): string {
  const { minute, hour, day, month, weekday } = schedule
  if (runs === 0) return 'Такого дня в календаре нет: задание не сработает никогда, и cron об этом не предупредит.'
  if (eitherDay(schedule)) return 'День месяца и день недели заданы оба, и cron хватает любого из двух. Поэтому «пятницу, 13-е» так не записать: выйдет каждое 13-е и каждая пятница.'
  if (month.values.some((value) => day.values[0]! > LONGEST[value - 1]!)) return 'Такое число есть не в каждом месяце. Где его нет, задание просто не сработает.'
  if (minute.values.length === 60 && hour.values.length < 24) return `За сутки ${hour.values.length * 60} ${plural(hour.values.length * 60, 'запуск', 'запуска', 'запусков')}: звёздочка в первом поле значит «каждая минута». Нужен один запуск — поставь туда \`0\`.`
  const [a = 0, b = 0] = minute.values
  const tail = 60 - (minute.values.at(-1) ?? 0) + a
  // Если часы заданы, после последней минуты ждать придётся не до следующего часа, и считать паузу незачем.
  if (minute.star && hour.values.length === 24 && minute.values.length > 1 && b - a !== tail) return `Час на такие шаги ровно не делится: после минуты ${minute.values.at(-1)} пауза будет ${tail} ${plural(tail, 'минута', 'минуты', 'минут')}, а не ${b - a}.`
  if (hour.values.length < 24 && day.values.length === 31 && weekday.values.length === 7) return 'Час здесь по часам сервера, а они идут по UTC. В Киеве в это время на два или три часа больше.'
  return `Сейчас на сервере вторник, 16 марта, 10:15 по UTC. От этой минуты и считаем.`
}
