import type { RunResult } from '@/shared/bench/types'
import { parts } from './format'
import { childrenOf, homeOf, textOf } from './fs'
import { runApart } from './run'
import { isUp, log } from './systemd'
import { fireTimer, nextFire } from './timers'
import type { Machine } from './types'

/** Работа по расписанию: разбор пяти полей, ближайшие запуски и часы, которые можно промотать вперёд. */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** Поля по порядку: как их зовёт crontab в ошибке, границы и имена вместо чисел. */
interface Field {
  name: string
  low: number
  high: number
  words?: string[]
}
const FIELDS: Field[] = [
  { name: 'minute', low: 0, high: 59 },
  { name: 'hour', low: 0, high: 23 },
  { name: 'day-of-month', low: 1, high: 31 },
  { name: 'month', low: 1, high: 12, words: ['', 'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] },
  { name: 'day-of-week', low: 0, high: 7, words: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] },
]
const SHORT: Record<string, string> = { hourly: '0 * * * *', daily: '0 0 * * *', midnight: '0 0 * * *', weekly: '0 0 * * 0', monthly: '0 0 1 * *', yearly: '0 0 1 1 *', annually: '0 0 1 1 *' }

export interface CronLine {
  /** Подходящие минуты, часы, дни месяца, месяцы и дни недели. */
  fields: number[][]
  /** Есть звёздочка в «дне месяца» или «дне недели»: должны подойти оба поля. Без неё хватает любого из двух. */
  star: boolean
  command: string
}

/** Одно поле: звёздочка, число, список, диапазон, шаг. null - записано неверно. */
function valuesOf(text: string, { low, high, words = [] }: Field): number[] | null {
  const value = (word: string) => (/^\d+$/.test(word) ? Number(word) : words.indexOf(word.toLowerCase()))
  const found: number[] = []
  for (const part of text.split(',')) {
    const [, from, to, step] = /^(\*|\w+)(?:-(\w+))?(?:\/(\d+))?$/.exec(part) ?? []
    if (!from || (from === '*' && to) || step === '0') return null
    // Шаг ставят только после звёздочки или диапазона: 5/15 для cron ошибка.
    if (step && from !== '*' && !to) return null
    const first = from === '*' ? low : value(from)
    const last = from === '*' ? high : to ? value(to) : first
    if (first < low || last > high || first > last) return null
    for (let at = first; at <= last; at += Number(step ?? 1)) found.push(at)
  }
  return found
}

/** Строка расписания. Если она неверна - ошибка словами crontab: bad minute. */
export function parseCron(line: string): CronLine | string {
  let rest = line.trim()
  const short = /^@(\w+)\s*/.exec(rest)
  if (short) {
    const command = rest.slice(short[0].length)
    // При загрузке, а не по часам: ближайшего запуска у такой строки нет.
    if (short[1] === 'reboot') return { fields: [[], [], [], [], []], star: true, command }
    const full = SHORT[short[1]!.toLowerCase()]
    if (!full) return 'bad time specifier'
    rest = `${full} ${command}`
  }
  const fields: number[][] = []
  let star = false
  for (const [index, field] of FIELDS.entries()) {
    const word = /^\S+/.exec(rest)?.[0] ?? ''
    const values = valuesOf(word, field)
    if (!values) return `bad ${field.name}`
    // Воскресенье бывает и нулём, и семёркой.
    fields.push(index === 4 ? values.map((day) => day % 7) : values)
    star ||= (index === 2 || index === 4) && word.startsWith('*')
    rest = rest.slice(word.length).trimStart()
  }
  return { fields, star, command: rest }
}

function nextRun({ fields, star }: CronLine, from: number): number | null {
  const [minutes, hours, days, months, weekdays] = fields as [number[], number[], number[], number[], number[]]
  // Дальше пяти лет не ищем: 30 февраля не наступит никогда.
  const end = from + 5 * 366 * DAY
  let at = (Math.floor(from / MINUTE) + 1) * MINUTE
  while (at < end) {
    const now = parts(at)
    const day = days.includes(now.day)
    const weekday = weekdays.includes(now.weekdayNumber)
    if (!months.includes(now.monthNumber) || !(star ? day && weekday : day || weekday)) at = (Math.floor(at / DAY) + 1) * DAY
    else if (!hours.includes(now.hours)) at = (Math.floor(at / HOUR) + 1) * HOUR
    else if (!minutes.includes(now.minutes)) at += MINUTE
    else return at
  }
  return null
}

/** Ближайшие запуски строки после from, мс. Хватает и пяти полей без команды. Неверная строка не запустится никогда. */
export function nextRuns(line: string, from: number, count: number): number[] {
  const cron = parseCron(line)
  const found: number[] = []
  if (typeof cron === 'string') return found
  for (let at = nextRun(cron, from); at !== null && found.length < count; at = nextRun(cron, at)) found.push(at)
  return found
}

// ---------- файл расписания ----------

const SETTING = /^([A-Za-z_]\w*)\s*=\s*(.*)$/

/** С этого текста начинается новое расписание в Ubuntu. */
export const BLANK_CRONTAB = `# Edit this file to introduce tasks to be run by cron.
#
# Each task to run has to be defined through a single line
# indicating with different fields when the task will be run
# and what command to run for the task
#
# Output of the crontab jobs (including errors) is sent through
# email to the user the crontab file belongs to (unless redirected).
#
# For more information see the manual pages of crontab(5) and cron(8)
#
# m h  dom mon dow   command
`

/** Проверить расписание целиком и записать. Одна неверная строка - и crontab не берёт ничего. */
export function installCrontab(m: Machine, user: string, label: string, text: string): { m: Machine; err: string } {
  if (text && !text.endsWith('\n')) return { m, err: "new crontab file is missing newline before EOF, can't install.\n" }
  for (const [index, raw] of text.split('\n').entries()) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || SETTING.test(line)) continue
    const cron = parseCron(line)
    const bad = typeof cron === 'string' ? cron : cron.command ? null : 'bad command'
    if (bad) return { m, err: `"${label}":${index + 1}: ${bad}\nerrors in crontab file, can't install.\n` }
  }
  return { m: { ...m, crontabs: { ...m.crontabs, [user]: text } }, err: '' }
}

/** Временный файл, который открывает crontab -e. На месте случайных букв стоит хозяин расписания: по нему понятно, чьё оно. */
export const crontabFile = (user: string) => `/tmp/crontab.${user}/crontab`
export const crontabOwner = (path: string) => /^\/tmp\/crontab\.([\w-]+)\/crontab$/.exec(path)?.[1]

/** Редактор после crontab -e закрыли с сохранением. */
export function saveCrontab(m: Machine, user: string, path: string, text: string): RunResult<Machine> {
  if (text === (m.crontabs[user] ?? BLANK_CRONTAB)) return { state: m, out: 'No modification made\n', code: 0 }
  // Перевод строки в конце nano дописывает сам.
  const { m: state, err } = installCrontab(m, user, path, text.endsWith('\n') ? text : `${text}\n`)
  return err ? { state, out: `${err}тренажёр: расписание осталось прежним. Открой его ещё раз: crontab -e\n`, code: 1 } : { state, out: 'crontab: installing new crontab\n', code: 0 }
}

// ---------- запуск ----------

interface Job extends CronLine {
  user: string
  env: Record<string, string>
}

/** Строки одного расписания. В системных файлах перед командой стоит ещё имя пользователя: там owner - null. */
function jobsIn(text: string, owner: string | null): Job[] {
  const env: Record<string, string> = {}
  return text.split('\n').flatMap((raw) => {
    const line = raw.trim()
    const setting = SETTING.exec(line)
    if (setting) env[setting[1]!] = setting[2]!.replace(/^(["'])(.*)\1$/, '$2')
    const cron = !line || line.startsWith('#') || setting ? '' : parseCron(line)
    if (typeof cron === 'string') return []
    const [, user = '', command = ''] = owner === null ? (/^(\S+)\s+(.*)$/.exec(cron.command) ?? []) : ['', owner, cron.command]
    return [{ ...cron, user, command, env: { ...env } }]
  })
}

function allJobs(m: Machine): Job[] {
  if (!isUp(m, 'cron')) return []
  // Файл с точкой в имени cron молча пропускает.
  const system = ['/etc/crontab', ...childrenOf(m.disk, '/etc/cron.d').filter((name) => !name.includes('.')).map((name) => `/etc/cron.d/${name}`)]
  const jobs = [...Object.entries(m.crontabs).flatMap(([user, text]) => jobsIn(text, user)), ...system.flatMap((path) => jobsIn(textOf(m, path), null))]
  // Папки cron.hourly и cron.daily на учебном сервере пустые, запускать в них нечего.
  return jobs.filter((job) => m.users[job.user] && !/\brun-parts\b/.test(job.command))
}

/** Первый голый знак % обрывает команду, а остальное уходит ей на ввод. Обычный процент пишут как \%. */
function cutPercent(line: string): { command: string; stdin: string | null } {
  const [command = '', ...input] = line.split(/(?<!\\)%/).map((part) => part.replaceAll('\\%', '%'))
  return { command, stdin: input.length > 0 ? `${input.join('\n')}\n` : null }
}

export interface CronRun {
  at: number
  /** Кто запустил: пользователь у cron, имя таймера у systemd. */
  who: string
  command: string
  code: number
  /** Что программа сказала, но никто не услышал: ответ не направили в файл. */
  lost: string
}

/** Ubuntu запускает cron с ключом -P: PATH у заданий тот же, что у служб. Переменных из .bashrc и папки ~/bin в нём нет. */
const PATH = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin'

function launch(m: Machine, job: Job, at: number): { m: Machine; run: CronRun } {
  const { command, stdin } = cutPercent(job.command)
  const { user } = job
  const pid = m.nextPid
  const started = log({ ...m, now: Math.max(m.now, at + 1000), nextPid: pid + 2 }, 'cron.service', `CRON[${pid + 1}]`, [`(${user}) CMD (${command})`])
  const env = { SHELL: '/bin/sh', PATH, HOME: homeOf(m, user), LOGNAME: user, ...job.env }
  const { m: done, out, code } = runApart(started, command, { user, env, stdin })
  const lost = out !== '' && job.env.MAILTO !== ''
  return { m: lost ? log(done, 'cron.service', `CRON[${pid}]`, ['(CRON) info (No MTA installed, discarding output)']) : done, run: { at, who: user, command, code, lost: out } }
}

/**
 * Промотать часы до until и выполнить всё, что должно было сработать: строки cron и таймеры systemd.
 * Задания идут в бедном окружении: sh, домашняя папка, ни одной переменной из сеанса ученика.
 */
export function passTime(m: Machine, until: number): { m: Machine; runs: CronRun[] } {
  let now = m
  let from = m.now
  const runs: CronRun[] = []
  for (;;) {
    const jobs = allJobs(now).map((job) => ({ job, at: nextRun(job, from) ?? Infinity }))
    const timers = Object.values(now.units).filter((unit) => unit.name.endsWith('.timer')).map((unit) => ({ unit, at: nextFire(unit, from) ?? Infinity }))
    const at = Math.min(...jobs.map((item) => item.at), ...timers.map((item) => item.at))
    if (at > until) return { m: { ...now, now: Math.max(now.now, until) }, runs }
    for (const { job } of jobs.filter((item) => item.at === at)) {
      const step = launch(now, job, at)
      now = step.m
      runs.push(step.run)
    }
    for (const { unit } of timers.filter((item) => item.at === at)) {
      const step = fireTimer({ ...now, now: Math.max(now.now, at) }, unit)
      now = step.m
      if (step.service) runs.push({ at, who: unit.name, command: step.service, code: step.code, lost: '' })
    }
    from = at
  }
}
