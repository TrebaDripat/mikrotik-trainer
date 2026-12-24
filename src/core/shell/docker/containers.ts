import { isResult, parseArgs, type Opts } from '../args'
import { absolute, find, isError, nameOf, readFile, writeFile } from '../fs'
import type { Ctx, Machine, Result } from '../types'
import { launch, remove, stop } from './engine'
import { execInside } from './exec'
import { innerOf, readInside, writeInside } from './inner'
import { DOCKER } from './manual'
import { needs, splitHead } from './run-command'
import { dockerOf, findContainer, imageName, refuse } from './state'
import { fill, isBroken } from './template'
import { ago, binary, columns, cutTo, lasting, metric, moment, short } from './text'
import type { Container } from './types'

/** Команды про контейнеры: ps, logs, exec, stop, start, rm и остальные. */

const HEALTH = { none: '', starting: ' (health: starting)', healthy: ' (healthy)', unhealthy: ' (unhealthy)' }
export const statusOf = (m: Machine, c: Container): string =>
  c.state === 'created' ? 'Created' : c.state === 'running' ? `Up ${lasting(m.now - c.started)}${HEALTH[c.health]}` : `${c.state === 'restarting' ? 'Restarting' : 'Exited'} (${c.exitCode}) ${ago(m.now - c.finished)}`

/** Слева от стрелки порт сервера, справа порт контейнера. Без стрелки - образ порт назвал, но наружу его не выставили. */
export function portsOf(c: Container): string {
  if (c.state !== 'running' || c.networks.includes('host')) return ''
  const inner = [...new Set([...c.exposed, ...c.ports.map((port) => port.inner)])].sort((a, b) => a - b)
  return inner
    .flatMap((number) => {
      const open = c.ports.filter((port) => port.inner === number)
      return open.length === 0 ? [`${number}/tcp`] : open.flatMap((port) => (port.ip === '0.0.0.0' ? ['0.0.0.0', '[::]'] : [port.ip]).map((ip) => `${ip}:${port.host}->${number}/tcp`))
    })
    .join(', ')
}
export const commandOf = (c: Container, full = false) => `"${full ? c.command : cutTo(c.command, 20)}"`

/** Выполнить для каждого контейнера по очереди и напечатать его имя: так отвечают stop, start, rm. */
function each(m: Machine, names: string[], step: (now: Machine, c: Container) => { m: Machine; error?: string }): Result {
  let now = m
  let out = ''
  let err = ''
  for (const name of names) {
    const c = findContainer(now, name)
    const done = c ? step(now, c) : { m: now, error: `No such container: ${name}` }
    now = done.m
    if (done.error) err += `Error response from daemon: ${done.error}\n`
    else out += `${name}\n`
  }
  return { m: now, out, err, code: err ? 1 : 0 }
}

export function ps({ m }: Ctx, opts: Opts): Result {
  let list = dockerOf(m).containers
  const count = opts.has('-l') ? 1 : Number(opts.get('-n') ?? 0)
  if (count > 0) list = list.slice(0, count)
  else if (!opts.has('-a', '--all') && !opts.all('-f', '--filter').some((rule) => rule.startsWith('status='))) list = list.filter((item) => item.state === 'running' || item.state === 'restarting')
  for (const rule of opts.all('-f', '--filter')) {
    const [key, value = ''] = rule.split('=')
    if (key === 'status') list = list.filter((item) => item.state === value)
    else if (key === 'name') list = list.filter((item) => item.name.includes(value))
    else return { err: `тренажёр: --filter здесь понимает только status= и name=\n`, code: 1 }
  }
  if (opts.has('-q')) return { out: list.map((item) => `${opts.has('--no-trunc') ? item.id : short(item.id)}\n`).join('') }
  const row = (c: Container) => ({ ID: short(c.id), Image: imageName(m, c), Command: commandOf(c), RunningFor: ago(m.now - c.created), Status: statusOf(m, c), Ports: portsOf(c), Names: c.name, State: c.state, Networks: c.networks.join(',') })
  const format = opts.get('--format')
  if (format) {
    const table = format.startsWith('table ')
    const text = fill(table ? format.slice(6) : format, list.map(row))
    if (isBroken(text)) return { err: `${text.broken}\n`, code: 1 }
    const head = [...format.matchAll(/\{\{\s*\.(\w+)\s*\}\}/g)].map(([, name = '']) => ({ ID: 'CONTAINER ID', RunningFor: 'CREATED' })[name] ?? name.toUpperCase())
    return { out: table ? columns([head, ...text.split('\n').filter(Boolean).map((line) => line.split('\t'))]) : text }
  }
  const full = opts.has('--no-trunc')
  return { out: columns([['CONTAINER ID', 'IMAGE', 'COMMAND', 'CREATED', 'STATUS', 'PORTS', 'NAMES'], ...list.map((c) => [full ? c.id : short(c.id), imageName(m, c), commandOf(c, full), ago(m.now - c.created), statusOf(m, c), portsOf(c), c.name])]) }
}

/**
 * Журнал. Обычный вывод и поток ошибок Docker хранит раздельно: на экране они вместе и по порядку,
 * а в трубу попадает только первый. Поэтому с grep пишут docker logs web 2>&1 | grep …
 */
export function logsOf(lines: Container['log'], { tail, stamps, tty, prefix = '' }: { tail?: string; stamps: boolean; tty: boolean; prefix?: string }): { out: string; err: string } {
  const count = tail === undefined || tail === 'all' ? lines.length : Number(tail)
  const shown = count > 0 ? lines.slice(-count) : []
  const text = (line: Container['log'][number]) => `${prefix}${stamps ? `${moment(line.at)} ` : ''}${line.text}\n`
  return tty ? { out: shown.map(text).join(''), err: '' } : { out: shown.filter((line) => !line.err).map(text).join(''), err: shown.filter((line) => line.err).map(text).join('') }
}
export const waiting = (what: string) => `^C\nтренажёр: ${what} -f ждал бы новых строк, пока не нажмёшь Ctrl+C\n`

export function logs({ m, tty }: Ctx, opts: Opts): Result {
  const [name = ''] = opts.rest
  const c = findContainer(m, name)
  if (!c) return refuse(`No such container: ${name}`)
  const text = logsOf(c.log, { tail: opts.get('--tail', '-n'), stamps: opts.has('-t'), tty })
  return { out: text.out + (opts.has('-f', '--follow') ? waiting('docker logs') : ''), err: text.err }
}

const SHELL = /(^|\/)(ba|a)?sh$/
/** Общая часть docker exec и docker compose exec. */
export function execIn(ctx: Ctx, c: Container, words: string[], opts: Opts, { input, screen }: { input: boolean; screen: boolean }): Result {
  const { m } = ctx
  if (c.state === 'restarting') return refuse(`container ${c.id} is restarting, wait until the container is running`)
  if (c.state !== 'running') return refuse(`container ${c.id} is not running`)
  if (screen && input && ctx.stdin !== null) return { err: 'cannot attach stdin to a TTY-enabled container because stdin is not a terminal\n', code: 1 }
  const env = Object.fromEntries(opts.all('-e').map((pair) => [pair.split('=')[0]!, pair.split('=').slice(1).join('=')]))
  const done = execInside(m, c.id, words, { user: opts.get('-u'), cwd: opts.get('-w'), env, stdin: input ? ctx.stdin : null, tty: ctx.tty && screen })
  if (done.missing) return { err: `OCI runtime exec failed: exec failed: unable to start container process: exec: "${words[0]}": executable file not found in $PATH\n`, code: 127 }
  if (words.length === 1 && SHELL.test(words[0]!) && ctx.stdin === null) {
    const inner = innerOf(m, c, opts.get('-u') || c.user, opts.get('-w') ?? c.workdir)
    const root = inner?.user === 'root'
    const who = root || inner?.users[inner.user]?.home !== '/' ? inner?.user : 'I have no name!'
    const prompt = words[0]!.includes('bash') ? `${who}@${short(c.id)}:${inner?.cwd}${root ? '#' : '$'} ` : `${root ? '#' : '$'} `
    return { out: `${prompt}exit\nтренажёр: в настоящем терминале ты теперь внутри контейнера, а exit вернул бы обратно. Здесь отдавай команду сразу: docker exec ${c.name} ls /\n` }
  }
  return opts.has('-d') ? { m: done.m } : done
}

const EXEC = DOCKER.sub!.exec!
export function exec(ctx: Ctx): Result {
  const [head, [name, ...words]] = splitHead(ctx.args, EXEC)
  const opts = parseArgs({ name: 'docker exec', args: head }, EXEC)
  if (isResult(opts)) return opts
  if (!name || words.length === 0) return needs('exec', '[OPTIONS] CONTAINER COMMAND [ARG...]', 2)
  const c = findContainer(ctx.m, name)
  return c ? execIn(ctx, c, words, opts, { input: opts.has('-i'), screen: opts.has('-t') }) : refuse(`No such container: ${name}`)
}

export const stopCommand = ({ m }: Ctx, opts: Opts): Result => each(m, opts.rest, (now, c) => ({ m: stop(now, c.id) }))
export const killCommand = ({ m }: Ctx, opts: Opts): Result => each(m, opts.rest, (now, c) => (c.state === 'running' ? { m: stop(now, c.id, true) } : { m: now, error: `cannot kill container: ${c.name}: container ${c.id} is not running` }))
export const restartCommand = ({ m }: Ctx, opts: Opts): Result =>
  each(m, opts.rest, (now, c) => {
    const { m: next, error } = launch(stop(now, c.id), c.id)
    return { m: next, ...(error && { error: `Cannot restart container ${c.name}: ${error.text}` }) }
  })
export const startCommand = ({ m }: Ctx, opts: Opts): Result => {
  const done = each(m, opts.rest, (now, c) => {
    if (c.state === 'running') return { m: now }
    const { m: next, error } = launch(now, c.id)
    return { m: next, ...(error && { error: error.text }) }
  })
  return done.err ? { ...done, err: `${done.err}failed to start containers: ${opts.rest.join(', ')}\n` } : done
}
export const rmCommand = ({ m }: Ctx, opts: Opts): Result =>
  // Удалить силой то, чего нет, Docker теперь ошибкой не считает.
  each(m, opts.has('-f', '--force') ? opts.rest.filter((name) => findContainer(m, name)) : opts.rest, (now, c) =>
    (c.state === 'running' || c.state === 'restarting') && !opts.has('-f', '--force')
      ? { m: now, error: `cannot remove container "/${c.name}": container is ${c.state}: stop the container before removing or force remove` }
      : { m: remove(now, c.id, opts.has('-v')) },
  )

export function port({ m }: Ctx, opts: Opts): Result {
  const c = findContainer(m, opts.rest[0] ?? '')
  if (!c) return refuse(`No such container: ${opts.rest[0] ?? ''}`)
  return { out: c.state === 'running' ? c.ports.flatMap((item) => (item.ip === '0.0.0.0' ? ['0.0.0.0', '[::]'] : [item.ip]).map((ip) => `${item.inner}/tcp -> ${ip}:${item.host}\n`)).join('') : '' }
}

export function stats({ m }: Ctx, opts: Opts): Result {
  const wanted = opts.rest.length > 0 ? opts.rest.map((name) => findContainer(m, name)) : dockerOf(m).containers.filter((item) => item.state === 'running' || opts.has('-a'))
  const lost = opts.rest.find((name) => !findContainer(m, name))
  if (lost) return refuse(`No such container: ${lost}`)
  const MIB = 1024 ** 2
  const rows = (wanted as Container[]).map((c) => {
    const limit = c.memLimit || m.memTotal
    // Счётчики сети растут вместе с журналом: чем больше гостей, тем больше байт.
    const net = c.state === 'running' ? `${metric(1400 + c.log.length * 640)} / ${metric(126 + c.log.length * 410)}` : '0B / 0B'
    return [short(c.id), c.name, `${(c.cpu).toFixed(2)}%`, `${binary(c.mem * MIB)} / ${binary(limit * MIB)}`, `${((c.mem / limit) * 100).toFixed(2)}%`, net, c.running?.program === 'postgres' ? '0B / 51.2MB' : '0B / 0B', String(c.state === 'running' ? (c.running?.program === 'nginx' ? 1 + m.cpus : c.running?.program === 'postgres' ? 7 : 1) : 0)]
  })
  return { out: columns([['CONTAINER ID', 'NAME', 'CPU %', 'MEM USAGE / LIMIT', 'MEM %', 'NET I/O', 'BLOCK I/O', 'PIDS'], ...rows]) + (opts.has('--no-stream') ? '' : '^C\nтренажёр: без --no-stream таблица обновлялась бы каждую секунду, пока не нажмёшь Ctrl+C\n') }
}

/** docker cp: файл между сервером и контейнером. */
export function cp({ m, user }: Ctx, opts: Opts): Result {
  const [from = '', to = ''] = opts.rest
  const split = (text: string) => (/^[^/.][^:]*:/.test(text) ? { c: findContainer(m, text.split(':')[0]!), name: text.split(':')[0]!, path: text.slice(text.indexOf(':') + 1) } : null)
  const [source, target] = [split(from), split(to)]
  if (!source === !target) return { err: source ? 'copying between containers is not supported\n' : 'must specify at least one container source\n', code: 1 }
  const side = (source ?? target)!
  if (!side.c) return refuse(`No such container: ${side.name}`)
  const done = (bytes: number, place: string) => `Successfully copied ${metric(Math.ceil(bytes / 512) * 512 + 1536)} to ${place}\n`
  if (source) {
    const text = readInside(m, side.c, absolute(m, source.path, '/'))
    if (text === null) return refuse(`Could not find the file ${source.path} in container ${side.name}`)
    const dir = find(m, to, user)
    const path = !isError(dir) && dir.node.kind === 'dir' ? `${dir.path}/${nameOf(source.path)}` : absolute(m, to)
    const next = writeFile(m, path, text, user)
    return isError(next) ? { err: `open ${path}: permission denied\n`, code: 1 } : { m: next, err: done(text.length, path) }
  }
  const file = readFile(m, from, user)
  if (isError(file)) return { err: file === 'EISDIR' ? 'тренажёр: docker cp здесь копирует только отдельные файлы\n' : `lstat ${absolute(m, from)}: no such file or directory\n`, code: 1 }
  const inner = innerOf(m, side.c, 'root')
  const at = side.path.endsWith('/') || inner?.disk[side.path]?.kind === 'dir' ? `${side.path.replace(/\/$/, '')}/${nameOf(absolute(m, from))}` : side.path
  return { m: writeInside(m, side.c.id, at, file.text), err: done(file.text.length, to) }
}
