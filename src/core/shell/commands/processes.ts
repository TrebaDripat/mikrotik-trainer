import type { Manual } from '@/shared/bench/types'
import { isResult, parseArgs } from '../args'
import { SHELL_PID } from '../expand'
import { clock, parts, table, two } from '../format'
import { jobsOf } from '../run'
import { log, putUnit, startUnit, unitOf, parseUnit } from '../systemd'
import type { Command, Machine, Proc, Result } from '../types'

export const topic = 'Процессы и память'

const memUsed = (m: Machine) => Math.min(m.memTotal - 40, m.memBase + m.procs.reduce((sum, proc) => sum + proc.mem, 0))
const load = (m: Machine) => m.procs.reduce((sum, proc) => sum + proc.cpu, 0) / 100
const mebi = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(mb >= 10240 ? 0 : 1)}Gi` : `${Math.round(mb)}Mi`)
const started = (m: Machine, at: number) => (m.now - at < 86_400_000 ? clock(at).slice(0, 5) : `${parts(at).month}${two(parts(at).day)}`)
const secondsOf = (m: Machine, proc: Proc) => Math.floor(((m.now - proc.started) / 1000) * (proc.cpu / 100))
/** Сколько процессорного времени съел: 414:32 в ps aux и top. */
const spent = (m: Machine, proc: Proc) => `${Math.floor(secondsOf(m, proc) / 60)}:${two(secondsOf(m, proc) % 60)}`
/** То же, но с часами: 06:54:32 в ps -ef. */
const spentHours = (m: Machine, proc: Proc) => {
  const seconds = secondsOf(m, proc)
  return [seconds / 3600, (seconds / 60) % 60, seconds % 60].map((part) => two(Math.floor(part))).join(':')
}
/** Система сама тоже состоит из процессов: без первого номера список выглядел бы ненастоящим. */
const everyone = (m: Machine): Proc[] => [{ pid: 1, ppid: 0, user: 'root', command: '/sbin/init', cpu: 0, mem: 13, started: m.boot, stat: 'Ss', ports: [] }, ...m.procs]

/** Колонки ps стоят на своих местах при любых числах: влево прижаты имена, вправо числа. */
const COLUMNS = {
  aux: [-8, 7, 4, 4, 6, 5, -8, -4, -5, 6],
  full: [-8, 7, 7, 2, -5, -8, 8],
  own: [7, -8, 8],
}
const psTable = (rows: string[][], widths: number[]) => rows.map((row) => `${row.map((cell, index) => ((widths[index] ?? 0) > 0 ? cell.padStart(widths[index]!) : cell.padEnd(-(widths[index] ?? 0)))).join(' ')}\n`).join('')

const psManual: Manual = { about: 'список работающих программ', flags: { '-e': 'все, а не только свои', '-f': 'подробно', '--sort': 'по чему сортировать: -%mem - сначала прожорливые' }, args: ['aux: все программы всех людей, подробно'] }
const ps: Command = {
  manual: psManual,
  run: (ctx) => {
    const bsd = ctx.args.find((word) => /^-?a?u?x$|^-?aux$/.test(word))
    const opts = parseArgs({ name: 'ps', args: ctx.args.filter((word) => word !== bsd) }, psManual)
    if (isResult(opts)) return opts
    const { m } = ctx
    const key = opts.get('--sort') ?? ''
    const list = [...everyone(m)]
    if (/mem|rss/.test(key)) list.sort((a, b) => (key.startsWith('-') ? b.mem - a.mem : a.mem - b.mem))
    if (/cpu/.test(key)) list.sort((a, b) => (key.startsWith('-') ? b.cpu - a.cpu : a.cpu - b.cpu))
    if (bsd) {
      const rows = list.map((proc) => [proc.user, String(proc.pid), proc.cpu.toFixed(1), ((proc.mem / m.memTotal) * 100).toFixed(1), String(Math.round(proc.mem * 3400)), String(Math.round(proc.mem * 1024)), proc.unit || proc.pid === 1 ? '?' : 'pts/0', proc.stat, started(m, proc.started), spent(m, proc), proc.command])
      return { out: psTable([['USER', 'PID', '%CPU', '%MEM', 'VSZ', 'RSS', 'TTY', 'STAT', 'START', 'TIME', 'COMMAND'], ...rows], COLUMNS.aux) }
    }
    if (opts.has('-e')) return { out: psTable([['UID', 'PID', 'PPID', 'C', 'STIME', 'TTY', 'TIME', 'CMD'], ...list.map((proc) => [proc.user, String(proc.pid), String(proc.ppid), String(Math.round(proc.cpu)), started(m, proc.started), proc.unit || proc.pid === 1 ? '?' : 'pts/0', spentHours(m, proc), proc.command])], COLUMNS.full) }
    const mine = jobsOf(m).map((proc) => [String(proc.pid), 'pts/0', spentHours(m, proc), proc.command.split(' ')[0]!.split('/').at(-1)!])
    return { out: psTable([['PID', 'TTY', 'TIME', 'CMD'], [String(SHELL_PID), 'pts/0', '00:00:00', 'bash'], ...mine, [String(m.nextPid), 'pts/0', '00:00:00', 'ps']], COLUMNS.own) }
  },
}

const top: Command = {
  manual: { about: 'живая таблица процессов: кто сколько ест', flags: { '-b': 'просто вывести текстом', '-n': 'сколько раз' }, takes: ['-n'] },
  run: ({ m }) => {
    const list = everyone(m).sort((a, b) => b.cpu - a.cpu || b.mem - a.mem).slice(0, 12)
    const used = memUsed(m)
    const cache = Math.min(m.memTotal - used, 1400)
    const busy = Math.min(100, m.procs.reduce((sum, proc) => sum + proc.cpu, 0) / m.cpus)
    const { hours, minutes } = parts(m.now)
    const averages = [1, 0.92, 0.8].map((share) => (load(m) * share).toFixed(2)).join(', ')
    const head = `top - ${two(hours)}:${two(minutes)}:${two(parts(m.now).seconds)} up ${uptimeText(m)},  1 user,  load average: ${averages}\nTasks: ${String(m.procs.length + 96).padStart(3)} total, ${String(m.procs.filter((proc) => proc.cpu > 50).length + 1).padStart(3)} running, ${String(m.procs.length + 95).padStart(3)} sleeping,   0 stopped, ${String(m.procs.filter((proc) => proc.stat === 'Z').length).padStart(3)} zombie\n%Cpu(s): ${busy.toFixed(1).padStart(4)} us,  0.7 sy,  0.0 ni, ${Math.max(0, 99.3 - busy).toFixed(1).padStart(4)} id,  0.0 wa,  0.0 hi,  0.0 si,  0.0 st\nMiB Mem : ${m.memTotal.toFixed(1).padStart(8)} total, ${(m.memTotal - used - cache).toFixed(1).padStart(8)} free, ${used.toFixed(1).padStart(8)} used, ${cache.toFixed(1).padStart(8)} buff/cache\nMiB Swap:      0.0 total,      0.0 free,      0.0 used. ${(m.memTotal - used).toFixed(1).padStart(8)} avail Mem\n\n`
    const rows = list.map((proc) => [String(proc.pid), proc.user, '20', '0', String(Math.round(proc.mem * 3400)), String(Math.round(proc.mem * 1024)), String(Math.round(proc.mem * 300)), proc.stat[0]!, proc.cpu.toFixed(1), ((proc.mem / m.memTotal) * 100).toFixed(1), `${spent(m, proc)}.00`, proc.command.split(' ')[0]!.split('/').at(-1)!])
    return { out: `${head}${table([['PID', 'USER', 'PR', 'NI', 'VIRT', 'RES', 'SHR', 'S', '%CPU', '%MEM', 'TIME+', 'COMMAND'], ...rows], { right: [0, 2, 3, 4, 5, 6, 8, 9, 10] })}тренажёр: настоящий top обновляется сам, выходят из него клавишей q\n` }
  },
}

export function uptimeText(m: Machine): string {
  const minutes = Math.floor((m.now - m.boot) / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const rest = minutes % 60
  return `${days > 0 ? `${days} day${days > 1 ? 's' : ''}, ` : ''}${hours > 0 ? `${String(hours).padStart(2)}:${two(rest)}` : `${rest} min`}`
}

const freeManual: Manual = { about: 'сколько памяти занято и сколько свободно', flags: { '-h': 'в понятных единицах', '-m': 'в мегабайтах' } }
const free: Command = {
  manual: freeManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, freeManual)
    if (isResult(opts)) return opts
    const { m } = ctx
    const used = memUsed(m)
    const cache = Math.min(m.memTotal - used, 1400)
    const show = (mb: number) => (opts.has('-h') ? mebi(mb) : opts.has('-m') ? String(Math.round(mb)) : String(Math.round(mb * 1024)))
    const cells = [m.memTotal, used, m.memTotal - used - cache, 1.2, cache, m.memTotal - used].map(show)
    return { out: `${'total'.padStart(20)}${['used', 'free', 'shared', 'buff/cache', 'available'].map((word) => word.padStart(12)).join('')}\nMem:    ${cells.map((cell) => cell.padStart(12)).join('')}\nSwap:   ${['0', '0', '0'].map((zero) => (opts.has('-h') ? `${zero}B` : zero).padStart(12)).join('')}\n` }
  },
}

/** Остановить процесс. Если он принадлежал службе, systemd решает, поднимать ли её снова. */
export function killProc(m: Machine, pid: number, signal: 'TERM' | 'KILL'): Machine {
  const proc = m.procs.find((item) => item.pid === pid)
  if (!proc) return m
  const next: Machine = { ...m, procs: m.procs.filter((item) => item.pid !== pid && item.ppid !== pid) }
  const unit = proc.unit ? unitOf(next, proc.unit) : null
  if (!unit) return next
  const said = log(next, unit.name, 'systemd[1]', [`${unit.name}: Main process exited, code=killed, status=${signal === 'KILL' ? '9/KILL' : '15/TERM'}`, ...(signal === 'KILL' ? [`${unit.name}: Failed with result 'signal'.`] : [`${unit.name}: Deactivated successfully.`])], signal === 'KILL' ? 'warning' : 'info')
  const down = putUnit(said, { ...unit, active: signal === 'KILL' ? 'failed' : 'inactive', sub: signal === 'KILL' ? 'failed' : 'dead', pid: null, since: m.now, running: undefined })
  const restart = parseUnit(unit.loaded).Service?.Restart?.at(-1) ?? 'no'
  // SIGTERM - это вежливая просьба, такой выход провалом не считается; on-failure поднимает только упавших.
  return restart === 'always' || (restart === 'on-failure' && signal === 'KILL') ? startUnit(putUnit(down, { ...down.units[unit.name]!, active: 'inactive' }), unit.name).m : down
}

function kill(m: Machine, user: string, pids: string[], signal: 'TERM' | 'KILL', name = 'kill'): Result {
  let now = m
  let err = ''
  const jobs = jobsOf(m)
  for (const word of pids) {
    // %1 - первая фоновая задача этого терминала.
    const job = /^%(\d+)$/.exec(word)
    const proc = job ? jobs[Number(job[1]) - 1] : everyone(now).find((item) => String(item.pid) === word)
    if (!proc && job) err += `-bash: ${name}: ${word}: no such job\n`
    else if (!proc) err += `-bash: ${name}: (${word}) - No such process\n`
    else if (user !== 'root' && proc.user !== user) err += `-bash: ${name}: (${word}) - Operation not permitted\n`
    else if (proc.pid !== 1) now = killProc(now, proc.pid, signal)
  }
  return { m: now, err, code: err ? 1 : 0 }
}
const signalOf = (word: string): 'TERM' | 'KILL' | null => (/^-(9|KILL|SIGKILL)$/.test(word) ? 'KILL' : /^-(15|TERM|SIGTERM)$/.test(word) ? 'TERM' : null)
const splitSignal = (args: string[]): { signal: 'TERM' | 'KILL'; rest: string[] } => {
  const signal = signalOf(args[0] ?? '')
  return { signal: signal ?? 'TERM', rest: signal ? args.slice(1) : args }
}
const matching = (m: Machine, pattern: string, full: boolean) => m.procs.filter((proc) => (full ? proc.command : proc.command.split(' ')[0]!.split('/').at(-1)!).includes(pattern))

export const commands: Record<string, Command> = {
  ps,
  top,
  htop: { ...top, pkg: 'htop', manual: { about: 'то же, что top, но цветной' } },
  free,
  uptime: { manual: { about: 'сколько сервер работает без перезагрузки и как он загружен' }, run: ({ m }) => ({ out: ` ${clock(m.now)} up ${uptimeText(m)},  1 user,  load average: ${[1, 0.92, 0.8].map((share) => (load(m) * share).toFixed(2)).join(', ')}\n` }) },
  nproc: { manual: { about: 'сколько ядер у процессора' }, run: ({ m }) => ({ out: `${m.cpus}\n` }) },
  kill: {
    manual: { about: 'останавливает процесс по номеру', flags: { '-9': 'убить сразу, не дав закончить дела', '-15': 'вежливо попросить закончить; так и без ключа' }, args: ['номер процесса, PID, или %1 — первая фоновая задача'] },
    run: ({ m, args, user }) => {
      const { signal, rest } = splitSignal(args)
      return rest.length === 0 ? { err: 'kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]\n', code: 2 } : kill(m, user, rest, signal)
    },
  },
  pkill: {
    manual: { about: 'останавливает процессы по имени', flags: { '-f': 'искать во всей командной строке', '-9': 'убить сразу' }, args: ['какое имя'] },
    run: ({ m, args, user }) => {
      const full = args.includes('-f')
      const { signal, rest } = splitSignal(args.filter((word) => word !== '-f'))
      const found = matching(m, rest[0] ?? '', full)
      return found.length === 0 ? { code: 1 } : kill(m, user, found.map((proc) => String(proc.pid)), signal, 'pkill')
    },
  },
  pgrep: {
    manual: { about: 'находит номера процессов по имени', flags: { '-f': 'искать во всей командной строке', '-a': 'показать и саму команду' }, args: ['какое имя'] },
    run: ({ m, args }) => {
      const found = matching(m, args.find((word) => !word.startsWith('-')) ?? '', args.includes('-f'))
      return { out: found.map((proc) => `${proc.pid}${args.includes('-a') ? ` ${proc.command}` : ''}\n`).join(''), code: found.length > 0 ? 0 : 1 }
    },
  },
}
