const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const two = (value: number) => String(value).padStart(2, '0')

/** Сервер живёт по UTC: так заведено, чтобы журналы разных машин сходились. */
export function parts(at: number) {
  const date = new Date(at)
  return {
    year: date.getUTCFullYear(),
    month: MONTHS[date.getUTCMonth()]!,
    monthNumber: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    weekday: DAYS[date.getUTCDay()]!,
    weekdayNumber: date.getUTCDay(),
    hours: date.getUTCHours(),
    minutes: date.getUTCMinutes(),
    seconds: date.getUTCSeconds(),
  }
}

/** 10:15:02 */
export const clock = (at: number) => {
  const { hours, minutes, seconds } = parts(at)
  return `${two(hours)}:${two(minutes)}:${two(seconds)}`
}
/** 2027-03-16 */
export const isoDay = (at: number) => {
  const { year, monthNumber, day } = parts(at)
  return `${year}-${two(monthNumber)}-${two(day)}`
}
/** Mar 16 10:15:02 - так начинаются строки журнала. */
export const stamp = (at: number) => `${parts(at).month} ${two(parts(at).day)} ${clock(at)}`

/** Время в ls -l: у свежих файлов часы, у старых год. */
export function listDate(at: number, now: number): string {
  const { month, day, hours, minutes, year } = parts(at)
  const old = now - at > 182 * 86_400_000 || at > now
  return `${month} ${String(day).padStart(2)} ${old ? ` ${year}` : `${two(hours)}:${two(minutes)}`}`
}

/** Размер как у df -h и ls -h: степени 1024, округление вверх, одна цифра после точки у маленьких. */
export function human(size: number): string {
  let value = size
  let unit = 0
  while (value >= 1024 && unit < 4) {
    value /= 1024
    unit++
  }
  if (unit === 0) return String(Math.ceil(value))
  const text = value < 10 ? (Math.ceil(value * 10) / 10).toFixed(1) : String(Math.ceil(value))
  return `${text}${['', 'K', 'M', 'G', 'T'][unit]}`
}

/** Таблица с выравниванием по ширине колонок. right - номера колонок, прижатых вправо. */
export function table(rows: string[][], { right = [], gap = 1 }: { right?: number[]; gap?: number } = {}): string {
  const widths: number[] = []
  for (const row of rows) row.forEach((cell, index) => (widths[index] = Math.max(widths[index] ?? 0, cell.length)))
  return rows
    .map((row) =>
      row
        .map((cell, index) => (right.includes(index) ? cell.padStart(widths[index]!) : index === row.length - 1 ? cell : cell.padEnd(widths[index]!)))
        .join(' '.repeat(gap)),
    )
    .map((line) => `${line}\n`)
    .join('')
}
