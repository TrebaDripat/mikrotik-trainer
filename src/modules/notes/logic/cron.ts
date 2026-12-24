import { plural } from '@/shared/plural'

/** Расписание cron: разобрать пять полей, сказать словами, посчитать ближайшие запуски. */

export interface CronField {
  title: string
  low: number
  high: number
  /** Что сюда можно писать: для подсказки под полем. */
  range: string
  names?: string[]
}

export const FIELDS: readonly CronField[] = [
  { title: 'минута', low: 0, high: 59, range: 'от 0 до 59' },
  { title: 'час', low: 0, high: 23, range: 'от 0 до 23' },
  { title: 'число', low: 1, high: 31, range: 'от 1 до 31' },
  { title: 'месяц', low: 1, high: 12, range: 'от 1 до 12 или jan–dec', names: ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] },
  { title: 'день недели', low: 0, high: 7, range: 'от 0 до 7 или sun–sat, воскресенье — и 0, и 7', names: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] },
]

export interface Cron {
  minutes: number[]
  hours: number[]
  days: number[]
  months: number[]
  weekdays: number[]
  /** Поле начинается со звёздочки: тогда второе поле дня сужает выбор, а не расширяет. */
  anyDay: boolean
  anyWeekday: boolean
}

const SHORT: Record<string, string> = { '@hourly': '0 * * * *', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@weekly': '0 0 * * 0', '@monthly': '0 0 1 * *', '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *' }

/** Пять полей из вставленной строки crontab, вместе с командой или без неё. null - это не расписание. */
export function splitLine(text: string): string[] | null {
  const words = text.trim().split(/\s+/)
  const full = SHORT[words[0]!.toLowerCase()]?.split(' ') ?? words
  return full.length >= 5 ? full.slice(0, 5) : null
}

function readField(text: string, { low, high, names = [] }: CronField): number[] | null {
  const value = (word: string): number | null => {
    const named = names.indexOf(word.toLowerCase())
    const number = named >= 0 ? named + low : /^\d{1,2}$/.test(word) ? Number(word) : NaN
    return number >= low && number <= high ? number : null
  }
  const found = new Set<number>()
  for (const part of text.split(',')) {
    const [, from, to, step] = /^(\*|[a-z\d]+)(?:-([a-z\d]+))?(?:\/(\d+))?$/i.exec(part) ?? []
    if (from === undefined) return null
    const star = from === '*'
    // Шаг cron понимает после звёздочки или диапазона: 5/15 он не примет.
    if ((star && to !== undefined) || (!star && to === undefined && step !== undefined)) return null
    const start = star ? low : value(from)
    const end = star ? high : to === undefined ? start : value(to)
    const by = Number(step ?? 1)
    if (start === null || end === null || end < start || by < 1) return null
    for (let at = start; at <= end; at += by) found.add(at)
  }
  return [...found].sort((a, b) => a - b)
}

/** Разбор. Не вышло - номер поля, которое cron не примет. */
export function parseCron(fields: readonly string[]): Cron | { wrong: number } {
  const lists: number[][] = []
  for (const [index, field] of FIELDS.entries()) {
    const list = readField((fields[index] ?? '').trim(), field)
    if (!list) return { wrong: index }
    lists.push(list)
  }
  const [minutes, hours, days, months, week] = lists as [number[], number[], number[], number[], number[]]
  return { minutes, hours, days, months, weekdays: [...new Set(week.map((day) => day % 7))].sort((a, b) => a - b), anyDay: fields[2]!.trim().startsWith('*'), anyWeekday: fields[4]!.trim().startsWith('*') }
}

// ---------- ближайшие запуски ----------

const DAY = 86_400_000

/** Время на часах, записанное как UTC: так перевод стрелок не сдвигает расчёт. */
export const wallClock = (date: Date): number => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes())

function onThisDay(cron: Cron, at: number): boolean {
  const date = new Date(at)
  if (!cron.months.includes(date.getUTCMonth() + 1)) return false
  const byDay = cron.days.includes(date.getUTCDate())
  const byWeek = cron.weekdays.includes(date.getUTCDay())
  // Заполнены оба поля - хватает любого. Это удивляет всех, но так устроен cron.
  return cron.anyDay || cron.anyWeekday ? byDay && byWeek : byDay || byWeek
}

/** Следующие запуски после from. Пусто - такого дня не бывает: 30 февраля. */
export function nextRuns(cron: Cron, from: number, count = 5): number[] {
  const out: number[] = []
  const today = Math.floor(from / DAY) * DAY
  // 29 февраля может не встретиться восемь лет подряд.
  for (let day = 0; day <= 366 * 8 && out.length < count; day++) {
    const at = today + day * DAY
    if (!onThisDay(cron, at)) continue
    for (const hour of cron.hours)
      for (const minute of cron.minutes) {
        const run = at + (hour * 60 + minute) * 60_000
        if (run > from && out.length < count) out.push(run)
      }
  }
  return out
}

// ---------- словами ----------

const two = (value: number) => String(value).padStart(2, '0')
const and = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} и ${items.at(-1)}`)
const some = (values: number[], word: (value: number) => string = String) => (values.length > 10 ? `${values.slice(0, 3).map(word).join(', ')} … ${word(values.at(-1)!)}` : and(values.map(word)))

/** Шаг, если значения идут ровно от нуля и делят круг без остатка: 0, 15, 30, 45 - это 15. */
function evenStep(values: number[], size: number): number | null {
  const step = size / values.length
  return values.length > 1 && values.every((value, index) => value === index * step) ? step : null
}

const WEEK = ['воскресеньям', 'понедельникам', 'вторникам', 'средам', 'четвергам', 'пятницам', 'субботам']
const MONTHS_OF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
const MONTHS_IN = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре']

/** Время суток. often - запусков так много, что слово «каждый день» уже лишнее. */
function timeWords({ minutes, hours }: Cron): { text: string; often: boolean } {
  if (minutes.length * hours.length <= 4) return { text: `в ${and(hours.flatMap((hour) => minutes.map((minute) => `${two(hour)}:${two(minute)}`)))}`, often: false }
  const step = evenStep(minutes, 60)
  const inHour = `в ${some(minutes, two)} минут`
  const rhythm = minutes.length === 60 ? 'каждую минуту' : step ? `каждые ${step} ${plural(step, 'минуту', 'минуты', 'минут')}` : null
  if (hours.length === 24) return { text: rhythm ?? `каждый час, ${inHour}`, often: true }
  const hourStep = evenStep(hours, 24)
  if (hourStep && !rhythm) return { text: `каждые ${hourStep} ${plural(hourStep, 'час', 'часа', 'часов')}, ${inHour}`, often: true }
  const solid = hours.every((hour, index) => hour === hours[0]! + index)
  if (!solid) return { text: `${rhythm ?? inHour}, только в часы ${some(hours)}`, often: false }
  const span = `с ${two(hours[0]!)}:${two(minutes[0]!)} до ${two(hours.at(-1)!)}:${two(minutes.at(-1)!)}`
  return { text: rhythm ? `${rhythm} ${span}` : minutes.length === 1 ? `каждый час ${span}` : `каждый час ${span}, ${inHour}`, often: false }
}

function dayWords({ days, months, weekdays, anyDay, anyWeekday }: Cron): string {
  const key = weekdays.join()
  const week = weekdays.length === 7 ? '' : key === '1,2,3,4,5' ? 'по будням' : key === '0,6' ? 'по выходным' : `по ${and([...weekdays.filter((day) => day > 0), ...weekdays.filter((day) => day === 0)].map((day) => WEEK[day]!))}`
  const everyMonth = months.length === 12
  const inMonths = everyMonth ? '' : `в ${and(months.map((month) => MONTHS_IN[month - 1]!))}`
  if (days.length === 31) return [week || (everyMonth ? '' : 'каждый день'), inMonths].filter(Boolean).join(' ')
  const dates =
    days.length === 1 && months.length === 1 ? `${days[0]} ${MONTHS_OF[months[0]! - 1]}`
    : days.length > 10 ? `по числам ${some(days)}${everyMonth ? '' : ` ${inMonths}`}`
    : `${and(days.map((day) => `${day}-го`))} числа ${everyMonth ? 'каждого месяца' : inMonths}`
  if (!week) return dates
  return anyDay || anyWeekday ? `${week}, но только ${dates}` : `${dates} и ещё ${week}`
}

export function cronInWords(cron: Cron): string {
  const time = timeWords(cron)
  const day = dayWords(cron) || (time.often ? '' : 'каждый день')
  const text = [day, time.text].filter(Boolean).join(' ')
  return text[0]!.toUpperCase() + text.slice(1)
}

/** Где в этом расписании обычно ошибаются. Сначала то, от чего больше вреда. null - ловушек не видно. */
export function cronTrap(cron: Cron, fields: readonly string[]): string | null {
  const { minutes, hours, days, months, anyDay, anyWeekday } = cron
  if (minutes.length === 60 && hours.length < 24) return `Звёздочка в минутах — это 60 запусков за час. Нужен один, ровно в ${two(hours[0]!)}:00, — поставь в минуты \`0\`.`
  if (!anyDay && !anyWeekday) return 'Заполнены и число, и день недели. Cron запустит, когда сойдётся любое из двух, а не оба сразу.'
  const last = minutes.at(-1)!
  const step = Number(/^\*\/(\d+)$/.exec(fields[0]!.trim())?.[1])
  if (step && 60 - last !== step) return `Шаг считается заново в начале каждого часа: после ${two(last)} минут сразу идёт 00, перерыв ${60 - last} вместо ${step}.`
  if (days[0]! > 28 && !(months.length === 1 && months[0] !== 2)) return `${days[0]}-е число есть не в каждом месяце. Где его нет, запуска не будет.`
  return null
}

const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']

/** «завтра в 03:00», «чт, 18 марта в 03:00»; чужой год дописывается. */
export function runLabel(run: number, now: number): string {
  const date = new Date(run)
  const time = `в ${two(date.getUTCHours())}:${two(date.getUTCMinutes())}`
  const away = Math.floor(run / DAY) - Math.floor(now / DAY)
  if (away < 2) return `${away === 0 ? 'сегодня' : 'завтра'} ${time}`
  const year = date.getUTCFullYear()
  return `${WEEKDAYS[date.getUTCDay()]}, ${date.getUTCDate()} ${MONTHS_OF[date.getUTCMonth()]}${year === new Date(now).getUTCFullYear() ? '' : ` ${year}`} ${time}`
}
