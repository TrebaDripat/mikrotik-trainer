import type { Health } from './types'

/** Разбор Dockerfile: инструкции, этапы и ошибки с номером строки теми же словами, что у настоящей сборки. */

export interface Line {
  name: string
  /** Ключи после имени: --from, --chown, --interval. */
  flags: Record<string, string>
  /** Всё остальное одной строкой, переносы убраны. */
  args: string
  /** То же вместе с ключами: так строку печатает сборка. */
  full: string
  /** Список, если написано в квадратных скобках: такую программу запускают напрямую, без оболочки. */
  json: string[] | null
  from: number
  to: number
}
export interface Stage {
  name: string
  base: string
  lines: Line[]
  head: Line
}
export interface Dockerfile {
  stages: Stage[]
  /** ARG до первого FROM. */
  args: Record<string, string>
}
/** Ошибка сборки. lines - какие строки файла показать под ней. */
export interface Trouble {
  text: string
  lines?: [number, number]
}
export const isTrouble = (value: object): value is Trouble => 'text' in value

const KNOWN = 'ADD ARG CMD COPY ENTRYPOINT ENV EXPOSE FROM HEALTHCHECK LABEL MAINTAINER ONBUILD RUN SHELL STOPSIGNAL USER VOLUME WORKDIR'.split(' ')

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) row = row.reduce<number[]>((next, up, j) => [...next, j === 0 ? i : Math.min(up + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))], [])
  return row.at(-1)!
}
const similar = (word: string) => KNOWN.map((known) => ({ known, far: distance(word, known) })).filter((item) => item.far < 3).sort((a, b) => a.far - b.far)[0]?.known

function listOf(text: string): string[] | null {
  if (!text.startsWith('[')) return null
  try {
    const value: unknown = JSON.parse(text)
    return Array.isArray(value) && value.every((item) => typeof item === 'string') ? value : null
  } catch {
    return null
  }
}

/** Инструкции по порядку: строки с «\» на конце склеиваются, комментарии внутри них пропускаются. */
function instructions(text: string): { raw: string; from: number; to: number }[] {
  const list: { raw: string; from: number; to: number }[] = []
  let open: { raw: string; from: number } | null = null
  text.split('\n').forEach((source, index) => {
    const line = source.replace(/\r$/, '')
    if (/^\s*#/.test(line) || (line.trim() === '' && !open)) return
    const more = /\\\s*$/.test(line)
    const body = line.replace(/\\\s*$/, '').trim()
    const now: { raw: string; from: number } = open ? { raw: `${open.raw} ${body}`.trim(), from: open.from } : { raw: body, from: index + 1 }
    if (more) open = now
    else {
      open = null
      list.push({ ...now, to: index + 1 })
    }
  })
  const rest = open as { raw: string; from: number } | null
  return rest ? [...list, { ...rest, to: rest.from }] : list
}

export function parseDockerfile(text: string): Dockerfile | Trouble {
  const stages: Stage[] = []
  const args: Record<string, string> = {}
  for (const { raw, from, to } of instructions(text)) {
    const [word = ''] = raw.split(/\s+/)
    const name = word.toUpperCase()
    const at = (message: string): Trouble => ({ text: `dockerfile parse error on line ${from}: ${message}`, lines: [from, to] })
    if (!KNOWN.includes(name)) {
      const close = similar(name)
      return at(`unknown instruction: ${word}${close ? ` (did you mean ${close}?)` : ''}`)
    }
    let rest = raw.slice(word.length).trim()
    const flags: Record<string, string> = {}
    for (let match = /^--([\w-]+)(?:=(\S+))?\s*/.exec(rest); match && name !== 'CMD' && name !== 'ENTRYPOINT'; match = /^--([\w-]+)(?:=(\S+))?\s*/.exec(rest)) {
      flags[match[1]!] = match[2] ?? 'true'
      rest = rest.slice(match[0].length)
    }
    if (rest === '') return at(`${name} requires ${name === 'FROM' ? 'either one or three arguments' : name === 'COPY' || name === 'ADD' ? 'at least two arguments, but only one was provided. Destination could not be determined' : 'exactly one argument'}`)
    if (/^<<-?\w/.test(rest)) return { text: 'тренажёр: многострочную запись <<EOF в Dockerfile здесь не собрать, соедини команды через && и \\', lines: [from, to] }
    const line: Line = { name, flags, args: rest, full: raw.slice(word.length).trim(), json: listOf(rest), from, to }
    if (name === 'FROM') {
      const words = rest.split(/\s+/)
      if (words.length !== 1 && !(words.length === 3 && /^as$/i.test(words[1]!))) return at('FROM requires either one or three arguments')
      stages.push({ name: words[2]?.toLowerCase() ?? '', base: words[0]!, lines: [], head: line })
      continue
    }
    if (name === 'COPY' || name === 'ADD') {
      if ((line.json ?? rest.split(/\s+/)).length < 2) return at(`${name} requires at least two arguments, but only one was provided. Destination could not be determined`)
    }
    if (stages.length === 0) {
      if (name !== 'ARG') return at('no build stage in current context')
      const [key = '', value = ''] = rest.split('=')
      args[key] = value
      continue
    }
    stages.at(-1)!.lines.push(line)
  }
  return stages.length > 0 ? { stages, args } : { text: 'the Dockerfile (Dockerfile) cannot be empty' }
}

/** Подставить ${ИМЯ}: из ARG и ENV, которые выше по файлу. */
export const substituteArgs = (text: string, values: Record<string, string>) => text.replace(/\$(?:\{(\w+)(?::-([^}]*))?\}|(\w+))/g, (_, name: string | undefined, fallback: string | undefined, bare: string | undefined) => values[name ?? bare ?? ''] || (fallback ?? ''))

/** ENV A=1 B="две штуки" и старая запись ENV A значение. */
export function parsePairs(text: string): Record<string, string> {
  if (!/^\w+=/.test(text)) return { [text.split(/\s+/)[0]!]: text.replace(/^\S+\s+/, '') }
  return Object.fromEntries([...text.matchAll(/([\w.-]+)=("(?:[^"\\]|\\.)*"|'[^']*'|\S*)/g)].map(([, name = '', value = '']) => [name, value.replace(/^(["'])(.*)\1$/, '$2')]))
}

/** 10s, 1m30s, 500ms - в секундах. */
export const seconds = (text: string) => [...text.matchAll(/([\d.]+)(ms|h|m|s)/g)].reduce((sum, [, value, unit]) => sum + Number(value) * { h: 3600, m: 60, s: 1, ms: 0.001 }[unit as 's'], 0)

/** HEALTHCHECK --interval=10s CMD … . Чего не указано, берётся по умолчанию: раз в 30 секунд, три неудачи подряд. */
export function parseHealth({ flags, args }: Line): Health | null {
  if (/^NONE$/i.test(args)) return null
  const command = args.replace(/^CMD\s+/i, '')
  return { test: listOf(command) ?? ['sh', '-c', command], interval: seconds(flags.interval ?? '30s'), startPeriod: seconds(flags['start-period'] ?? '0s'), retries: Number(flags.retries ?? 3) }
}

/** Кусок файла вокруг строки с ошибкой: по две строки сверху и снизу, сама она отмечена стрелками. */
export function excerpt(text: string, [from, to]: [number, number], name: string): string {
  const lines = text.split('\n')
  const around = from === to ? 2 : 1
  const first = Math.max(1, from - around)
  const shown = lines.slice(first - 1, Math.min(lines.length, to + around))
  return `${name}:${from}\n--------------------\n${shown.map((line, index) => ` ${String(first + index).padStart(3)} | ${first + index >= from && first + index <= to ? '>>>' : '   '} ${line}\n`).join('')}--------------------\n`
}
