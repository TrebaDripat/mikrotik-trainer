import { nextRuns } from './cron'
import { ago, clock, isoDay, parts, table } from './format'
import { textOf } from './fs'
import { runApart } from './run'
import { descriptionOf, log, parseEnv, parseUnit, putUnit, startUnit, unitName, unitOf, type Outcome } from './systemd'
import type { JournalLine, Machine, Unit } from './types'

/** Таймеры systemd: когда сработают, что запускают, и сами службы-разовики Type=oneshot. */

const DAY = 86_400_000
const NAMED: Record<string, string> = { minutely: '* * * * *', hourly: '0 * * * *', daily: '0 0 * * *', weekly: '0 0 * * 1', monthly: '0 0 1 * *' }

/** OnCalendar - те же пять полей cron, только записаны иначе: Mon..Fri *-*-* 03:00:00. null - сложнее, чем умеет тренажёр. */
export function calendarLine(text: string): string | null {
  const name = text.trim().toLowerCase()
  if (NAMED[name]) return NAMED[name]
  const match = /^(?:([a-z.,]+)\s+)?(?:\*-([\d*,/]+)-([\d*,/]+)\s+)?([\d*,/]+):([\d*,/]+)(?::\d+)?$/.exec(name)
  if (!match) return null
  const [, week = '*', month = '*', day = '*', hour = '', minute = ''] = match
  const field = (part: string, high: number) =>
    part
      .split(',')
      .map((item) => {
        const [from = '', step] = item.split('/')
        if (!step) return from === '*' ? from : String(Number(from))
        return from === '*' ? `*/${step}` : `${Number(from)}-${high}/${step}`
      })
      .join(',')
  return [field(minute, 59), field(hour, 23), field(day, 31), field(month, 12), week.replaceAll('..', '-').replace(/[a-z]+/g, (word) => word.slice(0, 3))].join(' ')
}

const timerOf = (unit: Unit) => parseUnit(unit.loaded).Timer ?? {}
/** Какую службу он запускает: по умолчанию ту, что зовут так же. */
export const serviceOf = (unit: Unit) => timerOf(unit).Unit?.at(-1) ?? unit.name.replace(/\.timer$/, '.service')

/** RandomizedDelaySec разводит серверы по времени. У нас случайность одна и та же, чтобы часы сходились. */
function delayOf(text = '0'): number {
  const [, count = '0', unit = 's'] = /^(\d+)\s*([a-z]*)/.exec(text) ?? []
  const seconds = Number(count) * (unit.startsWith('d') ? 86_400 : unit.startsWith('h') ? 3600 : unit.startsWith('m') ? 60 : 1)
  return Math.min(seconds, 47 * 60 + 12) * 1000
}

function firesAfter(unit: Unit, from: number): number | null {
  const { OnCalendar = [], RandomizedDelaySec } = timerOf(unit)
  const shift = delayOf(RandomizedDelaySec?.at(-1))
  const found = OnCalendar.flatMap((text) => calendarLine(text) ?? []).flatMap((line) => nextRuns(line, from - shift, 1))
  return found.length > 0 ? Math.min(...found) + shift : null
}

/** Когда таймер сработает после from. Выключенный не сработает. */
export const nextFire = (unit: Unit, from: number) => (unit.active === 'active' ? firesAfter(unit, from) : null)

/** Когда срабатывал в последний раз. Выключенный это помнит. */
function lastFire(m: Machine, unit: Unit): number | null {
  const on = unit.active === 'active'
  const end = on ? m.now : unit.since
  let last: number | null = null
  for (let at = firesAfter(unit, on ? Math.max(unit.since, end - 40 * DAY) : end - 40 * DAY); at !== null && at <= end; at = firesAfter(unit, at)) last = at
  return last
}

export const isOneshot = (unit: Unit) => parseUnit(unit.loaded).Service?.Type?.at(-1) === 'oneshot'

/** Служба-разовик: сделала дело и закончилась. */
export function runOneshot(m: Machine, name: string): Outcome {
  const unit = unitOf(m, name)
  if (!unit) return { m, err: `Failed to start ${unitName(name)}: Unit ${unitName(name)} not found.\n`, code: 5 }
  const { Service = {} } = parseUnit(unit.loaded)
  const command = Service.ExecStart?.at(-1) ?? ''
  const [binary = ''] = command.split(/\s+/)
  const label = `${unit.name} - ${descriptionOf(unit)}`
  const files = (Service.EnvironmentFile ?? []).map((path) => textOf(m, path.replace(/^-/, '')))
  const env = { PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin', LANG: 'C.UTF-8', ...parseEnv([...files, ...(Service.Environment ?? []).map((line) => line.replace(/^"(.*)"$/, '$1'))].join('\n')) }
  const say = (now: Machine, lines: string[], level: JournalLine['level'] = 'info') => log(now, unit.name, 'systemd[1]', lines, level)

  const pid = m.nextPid
  const { m: ran, out, code } = runApart(say({ ...m, nextPid: pid + 1 }, [`Starting ${label}...`]), command, { user: Service.User?.at(-1) ?? 'root', env, cwd: Service.WorkingDirectory?.at(-1) ?? '/' })
  const done: Unit = { ...unit, active: 'inactive', sub: 'dead', pid: null, since: ran.now, status: undefined }
  if (code === 126 || code === 127) {
    const reason = code === 126 ? 'Permission denied' : 'No such file or directory'
    return failed(say(ran, [`${unit.name}: Failed at step EXEC spawning ${binary}: ${reason}`], 'err'), done, '203/EXEC', label)
  }
  const said = log(ran, unit.name, `${binary.split('/').at(-1)}[${pid}]`, out.split('\n').filter(Boolean), code === 0 ? 'info' : 'err')
  if (code !== 0) return failed(said, done, `${code}/${code === 1 ? 'FAILURE' : 'n/a'}`, label)
  return { m: putUnit(say(said, [`${unit.name}: Deactivated successfully.`, `Finished ${label}.`]), done), err: '', code: 0 }
}

function failed(m: Machine, unit: Unit, status: string, label: string): Outcome {
  const said = log(m, unit.name, 'systemd[1]', [`${unit.name}: Main process exited, code=exited, status=${status}`, `${unit.name}: Failed with result 'exit-code'.`, `Failed to start ${label}.`], 'err')
  return { m: putUnit(said, { ...unit, active: 'failed', sub: 'failed', status }), err: `Job for ${unit.name} failed because the control process exited with error code.\nSee "systemctl status ${unit.name}" and "journalctl -xeu ${unit.name}" for details.\n`, code: 1 }
}

/** Таймер сработал. service пусто, если запускать на учебном сервере нечего. */
export function fireTimer(m: Machine, timer: Unit): { m: Machine; service: string; code: number } {
  const service = unitOf(m, serviceOf(timer))
  if (!service) return { m, service: '', code: 0 }
  const { m: next, code } = isOneshot(service) ? runOneshot(m, service.name) : startUnit(m, service.name)
  return { m: next, service: service.name, code }
}

// ---------- на экран ----------

const stamp = (at: number | null) => (at === null ? '-' : `${parts(at).weekday} ${isoDay(at)} ${clock(at)} UTC`)
const left = (m: Machine, at: number) => ago(at - m.now).replace(/ ago$/, '')

/** systemctl list-timers. Выключенные видны только с --all. */
export function timersText(m: Machine, all: boolean): string {
  const rows = Object.values(m.units)
    .filter((unit) => unit.name.endsWith('.timer') && (all || unit.active === 'active'))
    .map((unit) => ({ unit, next: nextFire(unit, m.now), last: lastFire(m, unit) }))
    .sort((a, b) => (a.next ?? Infinity) - (b.next ?? Infinity))
    .map(({ unit, next, last }) => [stamp(next), next === null ? '-' : left(m, next), stamp(last), last === null ? '-' : ago(m.now - last), unit.name, serviceOf(unit)])
  return `${table([['NEXT', 'LEFT', 'LAST', 'PASSED', 'UNIT', 'ACTIVATES'], ...rows], { right: [1, 3] })}\n${rows.length} timers listed.\n${all ? '' : 'Pass --all to see loaded but inactive timers, too.\n'}`
}

/** Две строки о таймере в systemctl status. */
export function triggerLines(m: Machine, unit: Unit): string[] {
  const next = nextFire(unit, m.now)
  return [`    Trigger: ${next === null ? 'n/a' : `${stamp(next)}; ${left(m, next)} left`}`, `   Triggers: ● ${serviceOf(unit)}`]
}
