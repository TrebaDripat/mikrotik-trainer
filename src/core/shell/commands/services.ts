import { green, red, yellow } from '@/shared/bench/ansi'
import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs } from '../args'
import { clock, isoDay, parts, stamp } from '../format'
import { textOf } from '../fs'
import { NGINX_CONF, readSites } from '../programs/nginx'
import { daemonReload, descriptionOf, enableUnit, isStale, reboot, reloadUnit, restartUnit, startUnit, stopUnit, unitName, unitOf, unitPath, type Outcome } from '../systemd'
import type { Command, JournalLine, Machine, Result, Unit } from '../types'

export const topic = 'Службы и журналы'

const DENIED = (verb: string, name: string) => `Failed to ${verb} ${unitName(name)}: Interactive authentication required.\nSee system logs and 'systemctl status ${unitName(name)}' for details.\n`

const some = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** Давность словами systemd: 2min 5s ago, 3h 12min ago, 1 month 11 days ago. */
export function ago(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const [minute, hour, day, week, month] = [60, 3600, 86_400, 604_800, 2_629_800]
  const text =
    s >= month ? `${some(Math.floor(s / month), 'month')} ${some(Math.floor((s % month) / day), 'day')}`
    : s >= week ? `${some(Math.floor(s / week), 'week')} ${some(Math.floor((s % week) / day), 'day')}`
    : s >= 2 * day ? some(Math.floor(s / day), 'day')
    : s >= 25 * hour ? `1 day ${Math.floor((s - day) / hour)}h`
    : s >= 6 * hour ? `${Math.floor(s / hour)}h`
    : s >= hour ? `${Math.floor(s / hour)}h ${Math.floor((s % hour) / minute)}min`
    : s >= 5 * minute ? `${Math.floor(s / minute)}min`
    : s >= minute ? `${Math.floor(s / minute)}min ${s % minute}s`
    : `${s}s`
  return `${text} ago`
}

const since = (m: Machine, at: number) => `since ${parts(at).weekday} ${isoDay(at)} ${clock(at)} UTC; ${ago(m.now - at)}`
export const journalText = (m: Machine, line: JournalLine) => `${stamp(line.at)} ${m.host} ${line.who}: ${line.text}`
const paintLine = (m: Machine, line: JournalLine, tty: boolean) => (!tty || line.level === 'info' ? journalText(m, line) : `${stamp(line.at)} ${m.host} ${line.who}: ${line.level === 'err' ? red(line.text) : yellow(line.text)}`)

const WORDS: Record<Unit['active'], string> = { active: 'active', inactive: 'inactive', failed: 'failed', activating: 'activating' }

function status(m: Machine, unit: Unit, tty: boolean): string {
  const paint = (text: string) => (!tty ? text : unit.active === 'active' ? green(text) : unit.active === 'failed' ? red(text) : unit.active === 'activating' ? yellow(text) : text)
  const dot = unit.active === 'failed' ? '×' : unit.active === 'inactive' ? '○' : '●'
  const proc = m.procs.find((item) => item.pid === unit.pid)
  const reason = unit.active === 'failed' || unit.active === 'activating' ? ` (Result: exit-code)` : ''
  const lines = [
    `${paint(dot)} ${unit.name} - ${descriptionOf(unit)}`,
    `     Loaded: loaded (${unitPath(m, unit.name)}; ${unit.enabled ? 'enabled' : 'disabled'}; preset: enabled)`,
    `     Active: ${paint(`${WORDS[unit.active]} (${unit.sub})`)}${reason}${unit.active === 'inactive' && unit.since <= m.boot ? '' : ` ${since(m, unit.since)}`}`,
  ]
  if (unit.status) lines.push(`    Process: ${m.nextPid - 1} ExecStart=${/ExecStart=(.*)/.exec(unit.loaded)?.[1] ?? ''} (code=exited, status=${unit.status})`, `   Main PID: ${m.nextPid - 1} (code=exited, status=${unit.status})`, '        CPU: 102ms')
  if (proc) {
    lines.push(`   Main PID: ${proc.pid} (${proc.command.split(/[\s]/)[0]!.split('/').at(-1)})`, '      Tasks: 1 (limit: 4573)', `     Memory: ${proc.mem.toFixed(1)}M (peak: ${(proc.mem * 1.1).toFixed(1)}M)`, '        CPU: 1.204s', `     CGroup: /system.slice/${unit.name}`, `             └─${proc.pid} ${proc.command}`)
  }
  const tail = m.journal.filter((line) => line.unit === unit.name).slice(-10)
  if (tail.length > 0) lines.push('', ...tail.map((line) => paintLine(m, line, tty)))
  const warn = isStale(m, unit) ? `Warning: The unit file, source configuration file or drop-ins of ${unit.name} changed on disk. Run 'systemctl daemon-reload' to reload units.\n` : ''
  return `${warn}${lines.join('\n')}\n`
}

const UNIT_ARG = ['какую службу']
const systemctlManual: Manual = {
  about: 'управляет службами: программами, которые работают сами',
  flags: { '--now': 'и сразу запустить или остановить', '--no-pager': 'вывести всё сразу', '--failed': 'только сломанные', '--type': 'какого вида', '--state': 'в каком состоянии', '-n': 'сколько строк журнала показать' },
  takes: ['-n'],
  sub: {
    status: { about: 'жива ли служба и что писала последним', args: UNIT_ARG },
    start: { about: 'запустить', args: UNIT_ARG },
    stop: { about: 'остановить', args: UNIT_ARG },
    restart: { about: 'остановить и запустить заново', args: UNIT_ARG },
    reload: { about: 'перечитать настройки, не останавливаясь', args: UNIT_ARG },
    enable: { about: 'включить автозапуск: поднимать после перезагрузки', args: UNIT_ARG },
    disable: { about: 'выключить автозапуск', args: UNIT_ARG },
    'daemon-reload': { about: 'перечитать файлы служб после правки' },
    'is-active': { about: 'одно слово: работает ли', args: UNIT_ARG },
    'is-enabled': { about: 'одно слово: включён ли автозапуск', args: UNIT_ARG },
    'list-units': { about: 'какие службы есть' },
    cat: { about: 'показать файл службы', args: UNIT_ARG },
    reboot: { about: 'перезагрузить сервер' },
  },
}

const CHANGES: Record<string, (m: Machine, name: string) => Outcome> = {
  start: startUnit,
  stop: stopUnit,
  restart: restartUnit,
  reload: reloadUnit,
  enable: (m, name) => enableUnit(m, name, true),
  disable: (m, name) => enableUnit(m, name, false),
}

const unitNames = (m: Machine) => [...new Set([...Object.keys(m.units), ...Object.keys(m.disk).filter((path) => /^\/(etc|usr\/lib)\/systemd\/system\/[^/]+\.service$/.test(path)).map((path) => path.split('/').at(-1)!)])]

const systemctl: Command = {
  manual: systemctlManual,
  complete: (m, words) => (words.length > 0 ? unitNames(m).map((name) => name.replace(/\.service$/, '')) : []),
  run: (ctx) => {
    const opts = parseArgs(ctx, systemctlManual)
    if (isResult(opts)) return opts
    const { m, user, tty } = ctx
    const [verb = 'list-units', ...names] = opts.rest
    if (opts.has('--failed') || (verb === 'list-units' && opts.get('--state') === 'failed')) {
      const failed = Object.values(m.units).filter((unit) => unit.active === 'failed')
      const rows = failed.map((unit) => `${tty ? red('●') : '●'} ${unit.name} loaded ${tty ? red('failed failed') : 'failed failed'} ${descriptionOf(unit)}\n`).join('')
      return { out: `  UNIT LOAD ACTIVE SUB DESCRIPTION\n${rows}\n${failed.length} loaded units listed.\n` }
    }
    if (verb === 'list-units' || verb === 'list-unit-files') {
      const units = Object.values(m.units).filter((unit) => unit.name.endsWith('.service'))
      const width = Math.max(...units.map((unit) => unit.name.length))
      return { out: `  ${'UNIT'.padEnd(width)} LOAD   ACTIVE   SUB     DESCRIPTION\n${units.map((unit) => `${unit.active === 'failed' ? '●' : ' '} ${unit.name.padEnd(width)} loaded ${unit.active.padEnd(8)} ${unit.sub.padEnd(7)} ${descriptionOf(unit)}\n`).join('')}\n${units.length} loaded units listed.\n` }
    }
    if (verb === 'daemon-reload') return user === 'root' ? { m: daemonReload(m) } : { err: 'Failed to reload daemon: Interactive authentication required.\n', code: 1 }
    if (verb === 'reboot') return user === 'root' ? rebooted(m) : { err: "Call to Reboot failed: Interactive authentication required.\n", code: 1 }
    if (!(verb in (systemctlManual.sub ?? {}))) return { err: `Unknown command verb '${verb}'.\n`, code: 1 }
    if (names.length === 0) return verb === 'status' ? { out: `● ${m.host}\n    State: ${Object.values(m.units).some((unit) => unit.active === 'failed') ? 'degraded' : 'running'}\n    Units: ${Object.keys(m.units).length} loaded\n     Jobs: 0 queued\n   Failed: ${Object.values(m.units).filter((unit) => unit.active === 'failed').length} units\n` } : { err: 'Too few arguments.\n', code: 1 }

    if (verb === 'status' || verb === 'is-active' || verb === 'is-enabled' || verb === 'cat') {
      let out = ''
      let err = ''
      let code = 0
      for (const name of names) {
        const unit = unitOf(m, name)
        if (!unit) {
          if (verb === 'is-active') out += 'inactive\n'
          else if (verb === 'is-enabled') out += 'not-found\n'
          else err += verb === 'cat' ? `No files found for ${unitName(name)}.\n` : `Unit ${unitName(name)} could not be found.\n`
          code = 4
        } else if (verb === 'cat') out += `# ${unitPath(m, name)}\n${unit.loaded}`
        else if (verb === 'is-active') {
          out += `${unit.active}\n`
          code ||= unit.active === 'active' ? 0 : 3
        } else if (verb === 'is-enabled') {
          out += `${unit.enabled ? 'enabled' : 'disabled'}\n`
          code ||= unit.enabled ? 0 : 1
        } else {
          out += `${out ? '\n' : ''}${status(m, unit, tty)}`
          code ||= unit.active === 'active' ? 0 : 3
        }
      }
      return { out, err, code }
    }

    if (user !== 'root') return { err: DENIED(verb, names[0]!), code: 1 }
    let now = m
    let err = ''
    let code = 0
    const actions = [verb, ...(opts.has('--now') ? [verb === 'enable' ? 'start' : 'stop'] : [])]
    for (const name of names)
      for (const action of actions) {
        const unit = unitOf(now, name)
        if (unit && isStale(now, unit) && action !== 'enable' && action !== 'disable') err += `Warning: The unit file, source configuration file or drop-ins of ${unit.name} changed on disk. Run 'systemctl daemon-reload' to reload units.\n`
        const result = CHANGES[action]!(now, name)
        now = result.m
        err += result.err
        code ||= result.code
      }
    return { m: now, err, code }
  },
}

function rebooted(m: Machine): Result {
  const next = reboot(m)
  return { m: next, out: `Connection to ${m.host} closed by remote host.\nтренажёр: прошла минута, сервер загрузился, ты снова вошёл.\n` }
}

// ---------- журнал ----------

const LEVELS: Record<string, JournalLine['level'][]> = { err: ['err'], '3': ['err'], error: ['err'], warning: ['err', 'warning'], '4': ['err', 'warning'] }

/** --since "10 min ago", "1 hour ago", today, "2027-03-16 10:00". */
function sinceMoment(m: Machine, text: string): number | null {
  const back = /^(\d+)\s*(s|sec|second|m|min|minute|h|hour|d|day)s?\s+ago$/.exec(text)
  if (back) {
    const unit = back[2]!
    return m.now - Number(back[1]) * (unit.startsWith('s') ? 1000 : unit.startsWith('m') ? 60_000 : unit.startsWith('h') ? 3_600_000 : 86_400_000)
  }
  if (text === 'today') return Date.parse(`${isoDay(m.now)}T00:00:00Z`)
  if (text === 'yesterday') return Date.parse(`${isoDay(m.now)}T00:00:00Z`) - 86_400_000
  const exact = Date.parse(`${text.trim().replace(' ', 'T')}${/\d\d:\d\d/.test(text) ? '' : 'T00:00'}Z`)
  return Number.isNaN(exact) ? null : exact
}

const journalManual: Manual = {
  about: 'показывает журнал: что писали службы и сама система',
  flags: { '-u': 'только эта служба', '-n': 'сколько последних строк', '-f': 'ждать новых строк', '-p': 'насколько важные: err - ошибки', '-e': 'сразу в конец', '-x': 'с пояснениями', '-b': 'с последней загрузки', '-k': 'только ядро', '--since': 'с какого времени', '--until': 'до какого времени', '--no-pager': 'вывести всё сразу', '--disk-usage': 'сколько места занимает журнал', '--vacuum-size': 'ужать журнал до размера', '-r': 'сначала новые', '-g': 'только строки с этим словом' },
  takes: ['-u', '-n', '-p', '--since', '--until', '-g'],
}

const journalctl: Command = {
  manual: journalManual,
  complete: (m, words) => (words.at(-1) === '-u' ? unitNames(m).map((name) => name.replace(/\.service$/, '')) : []),
  run: (ctx) => {
    const opts = parseArgs(ctx, journalManual)
    if (isResult(opts)) return opts
    const { m, user, tty } = ctx
    if (opts.has('--disk-usage')) return { out: `Archived and active journals take up ${(24 + m.journal.length / 40).toFixed(1)}M in the file system.\n` }
    if (opts.has('--vacuum-size')) return user === 'root' ? { out: 'Vacuuming done, freed 0B of archived journals from /var/log/journal.\n' } : { err: 'Failed to delete archived journal: Permission denied\n', code: 1 }
    let lines = m.journal
    const units = opts.all('-u').map(unitName)
    if (units.length > 0) lines = lines.filter((line) => line.unit !== undefined && units.includes(line.unit))
    if (opts.has('-k')) lines = lines.filter((line) => line.who === 'kernel')
    if (opts.has('-b')) lines = lines.filter((line) => line.at >= m.boot)
    const level = opts.get('-p')
    if (level) {
      if (!LEVELS[level]) return notHere('journalctl -p здесь знает err и warning')
      lines = lines.filter((line) => LEVELS[level]!.includes(line.level))
    }
    for (const flag of ['--since', '--until'] as const) {
      const text = opts.get(flag)
      if (text === undefined) continue
      const moment = sinceMoment(m, text)
      if (moment === null) return { err: `Failed to parse timestamp: ${text}\n`, code: 1 }
      lines = lines.filter((line) => (flag === '--since' ? line.at >= moment : line.at <= moment))
    }
    const word = opts.get('-g')
    if (word) lines = lines.filter((line) => line.text.toLowerCase().includes(word.toLowerCase()))
    const count = opts.get('-n') ?? (opts.has('-f') ? '10' : opts.has('-e') || opts.has('-x') ? '40' : undefined)
    if (count !== undefined) lines = lines.slice(-Number(count))
    if (opts.has('-r')) lines = [...lines].reverse()
    // Кто не в группе adm, видит только свои строки.
    const hint = user !== 'root' && !m.users[user]?.groups.includes('adm') ? 'Hint: You are currently not seeing messages from other users and the system.\n' : ''
    if (lines.length === 0) return { out: `${hint}-- No entries --\n` }
    return { out: `${hint}${lines.map((line) => `${paintLine(m, line, tty)}\n`).join('')}${opts.has('-f') ? '^C\nтренажёр: journalctl -f ждал бы новых строк, пока не нажмёшь Ctrl+C\n' : ''}` }
  },
}

export const commands: Record<string, Command> = {
  systemctl,
  journalctl,
  service: { manual: { about: 'старый способ управлять службами', args: ['какой', 'что сделать'] }, run: (ctx) => systemctl.run({ ...ctx, name: 'systemctl', args: [ctx.args[1] ?? 'status', ctx.args[0] ?? ''] }) },
  reboot: { manual: { about: 'перезагружает сервер' }, run: ({ m, user }) => (user === 'root' ? rebooted(m) : { err: 'Call to Reboot failed: Interactive authentication required.\n', code: 1 }) },
  nginx: {
    pkg: 'nginx',
    manual: { about: 'сама программа nginx; руками её зовут, чтобы проверить настройки', flags: { '-t': 'проверить настройки, ничего не меняя', '-T': 'проверить и показать все настройки', '-v': 'версия', '-s': 'отправить сигнал: reload, stop' }, takes: ['-s'] },
    run: (ctx) => nginxCommand(ctx.m, ctx.args, ctx.user),
  },
}

function nginxCommand(m: Machine, args: string[], user: string): Result {
  if (args.includes('-v')) return { err: 'nginx version: nginx/1.24.0 (Ubuntu)\n' }
  if (args.includes('-t') || args.includes('-T')) {
    const warn = user === 'root' ? '' : 'nginx: [warn] the "user" directive makes sense only if the master process runs with super-user privileges, ignored in /etc/nginx/nginx.conf:1\n'
    if (user !== 'root') return { err: `${warn}nginx: [emerg] cannot load certificate key "/etc/letsencrypt/live/shop.example/privkey.pem": BIO_new_file() failed (SSL: error:8000000D:system library::Permission denied)\nnginx: configuration file ${NGINX_CONF} test failed\n`, code: 1 }
    const sites = readSites(m)
    if (typeof sites === 'string') return { err: `nginx: [emerg] ${sites}\nnginx: configuration file ${NGINX_CONF} test failed\n`, code: 1 }
    return { err: `nginx: the configuration file ${NGINX_CONF} syntax is ok\nnginx: configuration file ${NGINX_CONF} test is successful\n`, out: args.includes('-T') ? `# configuration file ${NGINX_CONF}:\n${textOf(m, NGINX_CONF)}` : '' }
  }
  if (args[0] === '-s' && args[1] === 'reload') {
    if (user !== 'root') return { err: 'nginx: [alert] kill(812, 1) failed (1: Operation not permitted)\n', code: 1 }
    const { m: next, err, code } = reloadUnit(m, 'nginx')
    return { m: next, err: code ? err : '', code }
  }
  return notHere(`запускать nginx руками здесь незачем: этим занимается systemctl start nginx`)
}
