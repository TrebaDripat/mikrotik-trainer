import { allowed, exists, find, isError, readFile, textOf } from './fs'
import { programFor } from './programs'
import type { JournalLine, Machine, Proc, Unit } from './types'

/** Службы systemd: чтение файла службы, запуск, перезапуск по кругу, автозапуск и перезагрузка сервера. */

const DIRS = ['/etc/systemd/system', '/usr/lib/systemd/system']

export const unitName = (name: string) => (/\.(service|timer|socket)$/.test(name) ? name : `${name}.service`)
export const unitPath = (m: Machine, name: string): string | null => DIRS.map((dir) => `${dir}/${unitName(name)}`).find((path) => exists(m, path)) ?? null

export type Section = Record<string, string[]>
/** Файл службы по разделам: Unit, Service, Install. */
export function parseUnit(text: string): Record<string, Section> {
  const file: Record<string, Section> = {}
  let section: Section = {}
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith(';')) continue
    const head = /^\[(\w+)\]$/.exec(line)
    if (head) {
      section = file[head[1]!] ??= {}
      continue
    }
    const cut = line.indexOf('=')
    if (cut > 0) (section[line.slice(0, cut).trim()] ??= []).push(line.slice(cut + 1).trim())
  }
  return file
}
export const descriptionOf = (unit: Unit) => parseUnit(unit.loaded).Unit?.Description?.[0] ?? unit.name

/** Служба со всем, что о ней знает systemd. Не читанная раньше служба читается с диска. */
export function unitOf(m: Machine, name: string): Unit | null {
  const full = unitName(name)
  if (m.units[full]) return m.units[full]
  const path = unitPath(m, full)
  return path ? { name: full, enabled: false, active: 'inactive', sub: 'dead', pid: null, since: m.boot, restarts: 0, loaded: textOf(m, path) } : null
}

export const putUnit = (m: Machine, unit: Unit): Machine => ({ ...m, units: { ...m.units, [unit.name]: unit } })

export function log(m: Machine, unit: string | undefined, who: string, lines: string[], level: JournalLine['level'] = 'info'): Machine {
  return lines.length === 0 ? m : { ...m, journal: [...m.journal, ...lines.map((text) => ({ at: m.now, unit, who, text, level }))].slice(-1500) }
}

/** Файл на диске новее того, что прочитал systemd. */
export const isStale = (m: Machine, unit: Unit) => {
  const path = unitPath(m, unit.name)
  return path !== null && textOf(m, path) !== unit.loaded
}

/** KEY=VALUE построчно: так пишут EnvironmentFile. Кавычки вокруг значения снимаются. */
export function parseEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    const cut = line.indexOf('=')
    if (!line || line.startsWith('#') || cut < 1) continue
    env[line.slice(0, cut).trim()] = line.slice(cut + 1).trim().replace(/^(["'])(.*)\1$/, '$2')
  }
  return env
}

interface Try {
  m: Machine
  ok: boolean
  status?: string
}

const systemd = (m: Machine, unit: string, lines: string[], level: JournalLine['level'] = 'info') => log(m, unit, 'systemd[1]', lines, level)

/** Одна попытка запуска: найти программу, проверить права и настройки, запустить. */
function attempt(m: Machine, unit: Unit): Try {
  const { Service = {} } = parseUnit(unit.loaded)
  const command = (Service.ExecStart?.at(-1) ?? '').replace(/^[-@+!]+/, '')
  const [binary = ''] = command.split(/\s+/)
  const user = Service.User?.at(-1) ?? 'root'
  const cwd = Service.WorkingDirectory?.at(-1) ?? '/'
  const pid = m.nextPid
  const who = `${binary.split('/').at(-1)}[${pid}]`
  const next: Machine = { ...m, nextPid: pid + 1 }
  const refuse = (status: string, who_: string, lines: string[]): Try => ({ m: log(next, unit.name, who_, lines, 'err'), ok: false, status })

  let env: Record<string, string> = {}
  for (const line of Service.EnvironmentFile ?? []) {
    const file = readFile(m, line.replace(/^-/, ''), 'root')
    if (!isError(file)) env = { ...env, ...parseEnv(file.text) }
    else if (!line.startsWith('-')) return { m: systemd(next, unit.name, [`${unit.name}: Failed to load environment files: No such file or directory`, `${unit.name}: Failed to run 'start' task: No such file or directory`], 'err'), ok: false }
  }
  for (const line of Service.Environment ?? []) for (const [whole, quoted] of line.matchAll(/"([^"]*)"|\S+/g)) env = { ...env, ...parseEnv(quoted ?? whole) }

  const inner = `(${(binary.split('/').at(-1) ?? '').slice(0, 8)})[${pid}]`
  if (!m.users[user]) return refuse('217/USER', inner, [`${unit.name}: Failed to determine user credentials: No such process`, `${unit.name}: Failed at step USER spawning ${binary}: No such process`])
  const place = find(m, cwd, user)
  if (isError(place)) return refuse('200/CHDIR', inner, [`${unit.name}: Changing to the requested working directory failed: ${place === 'EACCES' ? 'Permission denied' : 'No such file or directory'}`, `${unit.name}: Failed at step CHDIR spawning ${binary}: ${place === 'EACCES' ? 'Permission denied' : 'No such file or directory'}`])
  const program = programFor(command)
  const file = find(m, binary, user)
  const reason = isError(file) ? (file === 'EACCES' ? 'Permission denied' : 'No such file or directory') : allowed(m, user, file.node, 'x') ? null : 'Permission denied'
  if (!program && reason) return refuse('203/EXEC', inner, [`${unit.name}: Unable to locate executable '${binary}': ${reason}`, `${unit.name}: Failed at step EXEC spawning ${binary}: ${reason}`])

  const started = program?.start(next, { user, env, cwd, command }) ?? { ok: true, log: [] }
  const logged = log(next, unit.name, who, started.log, started.ok ? 'info' : 'err')
  if (!started.ok) return { m: logged, ok: false, status: started.status ?? '1/FAILURE' }
  const proc: Proc = { pid, ppid: 1, user, command, cpu: started.cpu ?? 0, mem: started.mem ?? 4, started: m.now, stat: 'S', unit: unit.name, ports: started.ports ?? [] }
  return { m: putUnit({ ...logged, procs: [...logged.procs, proc] }, { ...unit, active: 'active', sub: 'running', status: undefined, pid, since: m.now, running: started.running }), ok: true }
}

export interface Outcome {
  m: Machine
  /** Что напечатает systemctl; пусто - всё хорошо и он молчит. */
  err: string
  code: number
}

/** Программы, которые сами говорят systemd «готова»: об их падении systemctl start узнаёт сразу. */
const tells = (unit: Unit) => /^(forking|notify|oneshot|exec)$/.test(parseUnit(unit.loaded).Service?.Type?.[0] ?? 'simple')
export const BURST = 5

export function startUnit(m: Machine, name: string): Outcome {
  const unit = unitOf(m, name)
  if (!unit) return { m, err: `Failed to start ${unitName(name)}: Unit ${unitName(name)} not found.\n`, code: 5 }
  if (unit.active === 'active') return { m, err: '', code: 0 }
  const label = `${unit.name} - ${descriptionOf(unit)}`
  // Таймер и сокет - не программы: процесса у них нет, они только ждут часа или гостя.
  if (/\.(timer|socket)$/.test(unit.name)) {
    const waits = unit.name.endsWith('.timer')
    return { m: systemd(putUnit(m, { ...unit, active: 'active', sub: waits ? 'waiting' : 'listening', since: m.now }), unit.name, [`${waits ? 'Started' : 'Listening on'} ${label}.`]), err: '', code: 0 }
  }
  const Service = parseUnit(unit.loaded).Service ?? {}
  const restart = Service.Restart?.at(-1) ?? 'no'
  const pause = parseFloat(Service.RestartSec?.at(-1) ?? '0.1') * 1000 || 100
  let now = m
  let status: string | undefined
  // Падает сразу - systemd пробует ещё, пока не решит, что хватит: пять раз за десять секунд.
  const tries = /^(on-failure|always|on-abnormal)$/.test(restart) && !tells(unit) ? BURST : 1
  for (let count = 1; count <= tries; count++) {
    if (count > 1) now = systemd({ ...now, now: now.now + pause }, unit.name, [`${unit.name}: Scheduled restart job, restart counter is at ${count - 1}.`])
    // Обычную программу systemd считает запущенной сразу, поэтому «Started» стоит раньше её собственных слов.
    now = systemd(now, unit.name, [tells(unit) ? `Starting ${label}...` : `Started ${label}.`])
    const result = attempt(now, unit)
    now = result.m
    if (result.ok) return { m: tells(unit) ? systemd(now, unit.name, [`Started ${label}.`]) : now, err: '', code: 0 }
    status = result.status
    now = systemd(now, unit.name, [...(status ? [`${unit.name}: Main process exited, code=exited, status=${status}`] : []), `${unit.name}: Failed with result 'exit-code'.`], 'warning')
  }
  // Реже пяти раз за десять секунд systemd не сдаётся: служба так и будет падать и вставать.
  const loops = tries > 1 && pause * BURST > 10_000
  if (tries > 1 && !loops) now = systemd(now, unit.name, [`${unit.name}: Scheduled restart job, restart counter is at ${tries}.`, `${unit.name}: Start request repeated too quickly.`, `${unit.name}: Failed with result 'exit-code'.`], 'warning')
  if (!loops) now = systemd(now, unit.name, [`Failed to start ${label}.`], 'err')
  const failed: Unit = { ...unit, active: loops ? 'activating' : 'failed', sub: loops ? 'auto-restart' : 'failed', status, pid: null, since: now.now, restarts: tries - 1, running: undefined }
  const err = tells(unit) ? `Job for ${unit.name} failed because the control process exited with error code.\nSee "systemctl status ${unit.name}" and "journalctl -xeu ${unit.name}" for details.\n` : ''
  return { m: putUnit(now, failed), err, code: err ? 1 : 0 }
}

export function stopUnit(m: Machine, name: string): Outcome {
  const unit = unitOf(m, name)
  if (!unit) return { m, err: `Failed to stop ${unitName(name)}: Unit ${unitName(name)} not loaded.\n`, code: 5 }
  if (unit.active === 'inactive' || unit.active === 'failed') return { m: putUnit(m, { ...unit, active: 'inactive', sub: 'dead' }), err: '', code: 0 }
  const label = `${unit.name} - ${descriptionOf(unit)}`
  const stopped = putUnit({ ...m, procs: m.procs.filter((proc) => proc.unit !== unit.name) }, { ...unit, active: 'inactive', sub: 'dead', pid: null, since: m.now, running: undefined })
  return { m: systemd(stopped, unit.name, [...(/\.(timer|socket)$/.test(unit.name) ? [] : [`Stopping ${label}...`]), `${unit.name}: Deactivated successfully.`, `${unit.name.endsWith('.socket') ? 'Closed' : 'Stopped'} ${label}.`]), err: '', code: 0 }
}

export function restartUnit(m: Machine, name: string): Outcome {
  if (!unitOf(m, name)) return { m, err: `Failed to restart ${unitName(name)}: Unit ${unitName(name)} not found.\n`, code: 5 }
  return startUnit(stopUnit(m, name).m, name)
}

/** Перечитать настройки, не останавливаясь. Ошибка в них старую работу не ломает: в этом и смысл reload. */
export function reloadUnit(m: Machine, name: string): Outcome {
  const unit = unitOf(m, name)
  if (!unit) return { m, err: `Failed to reload ${unitName(name)}: Unit ${unitName(name)} not found.\n`, code: 5 }
  if (!parseUnit(unit.loaded).Service?.ExecReload) return { m, err: `Failed to reload ${unit.name}: Job type reload is not applicable for unit ${unit.name}.\n`, code: 1 }
  if (unit.active !== 'active') return { m, err: `${unit.name} is not active, cannot reload.\n`, code: 1 }
  const proc = m.procs.find((item) => item.unit === unit.name)
  const program = proc && programFor(proc.command)
  const label = `${unit.name} - ${descriptionOf(unit)}`
  if (!proc || !program) return { m, err: '', code: 0 }
  const started = program.start({ ...m, procs: m.procs.filter((item) => item.unit !== unit.name) }, { user: proc.user, env: {}, cwd: '/', command: proc.command })
  if (!started.ok) {
    const said = systemd(log(systemd(m, unit.name, [`Reloading ${label}...`]), unit.name, `${proc.command.split(/[\s/]+/).find((word) => word && word !== 'usr' && word !== 'sbin')}[${m.nextPid}]`, started.log, 'err'), unit.name, [`${unit.name}: Control process exited, code=exited, status=1/FAILURE`, `Reload failed for ${label}.`], 'warning')
    return { m: { ...said, nextPid: m.nextPid + 1 }, err: `Job for ${unit.name} failed because the control process exited with error code.\nSee "systemctl status ${unit.name}" and "journalctl -xeu ${unit.name}" for details.\n`, code: 1 }
  }
  const procs = m.procs.map((item) => (item === proc ? { ...item, ports: started.ports ?? item.ports } : item))
  return { m: systemd(putUnit({ ...m, procs }, { ...unit, running: started.running }), unit.name, [`Reloading ${label}...`, `Reloaded ${label}.`]), err: '', code: 0 }
}

/** Включить или выключить автозапуск. */
export function enableUnit(m: Machine, name: string, enabled: boolean): Outcome {
  const unit = unitOf(m, name)
  if (!unit) return { m, err: `Failed to ${enabled ? 'enable' : 'disable'} unit: Unit file ${unitName(name)} does not exist.\n`, code: 1 }
  if (unit.enabled === enabled) return { m, err: '', code: 0 }
  const target = parseUnit(unit.loaded).Install?.WantedBy?.[0]
  if (enabled && !target)
    return { m, err: 'The unit files have no installation config (WantedBy=, RequiredBy=, UpheldBy=,\nAlso=, or Alias= settings in the [Install] section, and DefaultInstance= for\ntemplate units). This means they are not meant to be enabled or disabled using systemctl.\n', code: 0 }
  const link = `/etc/systemd/system/${target}.wants/${unit.name}`
  return { m: putUnit(m, { ...unit, enabled }), err: enabled ? `Created symlink ${link} → ${unitPath(m, name)}.\n` : `Removed "${link}".\n`, code: 0 }
}

/** systemctl daemon-reload: прочитать файлы служб заново. Работающие программы об этом не узнают. */
export function daemonReload(m: Machine): Machine {
  const units = Object.fromEntries(
    Object.values(m.units).flatMap((unit) => {
      const path = unitPath(m, unit.name)
      return path ? [[unit.name, { ...unit, loaded: textOf(m, path) }]] : unit.active === 'active' ? [[unit.name, unit]] : []
    }),
  )
  return { ...m, units }
}

/** Перезагрузка: всё, что работало, исчезает, поднимаются только службы с автозапуском. */
export function reboot(m: Machine): Machine {
  const off: Machine = {
    ...daemonReload(m),
    now: m.now + 45_000,
    boot: m.now + 30_000,
    procs: [],
    nextPid: 600,
    user: m.vars.SUDO_USER ?? m.user,
    cwd: m.users[m.vars.SUDO_USER ?? m.user]?.home ?? '/',
    vars: {},
    exported: [],
    disk: Object.fromEntries(Object.entries(m.disk).filter(([path]) => !path.startsWith('/tmp/'))),
  }
  const cold: Machine = { ...off, units: Object.fromEntries(Object.values(off.units).map((unit) => [unit.name, { ...unit, active: 'inactive' as const, sub: 'dead', pid: null, since: off.boot, restarts: 0, status: undefined, running: undefined }])) }
  // База раньше программ, программы раньше nginx.
  const rank = (name: string) => (/postgres|redis/.test(name) ? 0 : /nginx/.test(name) ? 2 : 1)
  return Object.values(cold.units)
    .filter((unit) => unit.enabled)
    .sort((a, b) => rank(a.name) - rank(b.name))
    .reduce((now, unit) => startUnit(now, unit.name).m, cold)
}

export const isUp = (m: Machine, name: string) => m.units[unitName(name)]?.active === 'active'
