import { randomFrom } from '@/shared/random'

/** Как Docker пишет номера, время, размеры и таблицы. */

/** Ширина экрана, на которую рассчитаны полоски сборки и Compose. */
export const WIDTH = 80

/** Шестнадцатеричная строка, которая зависит только от зерна: номера похожи на настоящие и не скачут от показа к показу. */
export function hex(seed: string, length = 64): string {
  let state = 2166136261
  for (const char of seed) state = Math.imul(state ^ char.codePointAt(0)!, 16777619)
  const next = randomFrom(state >>> 0)
  return Array.from({ length }, () => Math.floor(next() * 16).toString(16)).join('')
}
export const short = (id: string) => id.slice(0, 12)

/** Давность словами: Less than a second, 5 minutes, About an hour, 3 days. */
export function lasting(ms: number): string {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  if (seconds < 1) return 'Less than a second'
  if (seconds === 1) return '1 second'
  if (seconds < 60) return `${seconds} seconds`
  const minutes = Math.floor(seconds / 60)
  if (minutes === 1) return 'About a minute'
  if (minutes < 60) return `${minutes} minutes`
  const hours = Math.floor(seconds / 3600 + 0.5)
  if (hours === 1) return 'About an hour'
  if (hours < 48) return `${hours} hours`
  if (hours < 24 * 14) return `${Math.floor(hours / 24)} days`
  if (hours < 24 * 60) return `${Math.floor(hours / 24 / 7)} weeks`
  if (hours < 24 * 730) return `${Math.floor(hours / 24 / 30)} months`
  return `${Math.floor(hours / 24 / 365)} years`
}
export const ago = (ms: number) => `${lasting(ms)} ago`

function scaled(value: number, step: number, units: string[], digits: number): string {
  let size = value
  let unit = 0
  while (size >= step && unit < units.length - 1) {
    size /= step
    unit++
  }
  return `${Number(size.toPrecision(digits))}${units[unit]}`
}
/** 57.3MB: у образов три значащие цифры, у system df четыре, степени тысячи. */
export const metric = (bytes: number, digits = 3) => scaled(bytes, 1000, ['B', 'kB', 'MB', 'GB', 'TB'], digits)
/** 58.4MiB: память считают по 1024. */
export const binary = (bytes: number) => scaled(bytes, 1024, ['B', 'KiB', 'MiB', 'GiB', 'TiB'], 4)

export const cutTo = (text: string, width: number) => (text.length > width ? `${text.slice(0, width - 1)}…` : text)

/** Таблица как у docker ps: между колонками три пробела, уже десяти знаков колонка не бывает. */
export function columns(rows: string[][]): string {
  const widths: number[] = []
  for (const row of rows) row.forEach((cell, index) => (widths[index] = Math.max(widths[index] ?? 7, cell.length)))
  return rows.map((row) => `${row.map((cell, index) => (index === row.length - 1 ? cell : cell.padEnd(widths[index]! + 3))).join('')}\n`).join('')
}

/** Слева текст, справа у самого края время или подпись. */
export const spread = (left: string, right: string, width = WIDTH) => `${left}${' '.repeat(Math.max(1, width - left.length - right.length))}${right}`

/** 2027-03-16T10:15:04Z */
export const moment = (at: number) => new Date(at).toISOString().replace('.000Z', 'Z')
