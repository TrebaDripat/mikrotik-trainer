import { absolute, FS_TEXT, isError, readFile } from '../fs'
import { isResult, parseArgs, type Opts } from '../args'
import type { Manual } from '@/shared/bench/types'
import type { Ctx, Machine, Result } from '../types'
import { create, launch, remove, stop, type Spec } from './engine'
import { pull } from './images'
import { containerById, findImage } from './state'
import { DOCKER } from './manual'
import type { Container, Mount } from './types'

/** docker run: разбор ключей -p, -v, -e и запуск. */

/** У run и exec ключи Docker стоят до образа, а всё после него - уже слова для программы внутри. */
export function splitHead(args: string[], manual: Manual): [head: string[], rest: string[]] {
  const takes = new Set(manual.takes)
  let at = 0
  while (at < args.length && args[at]!.startsWith('-') && args[at] !== '-') {
    const word = args[at]!
    if (word === '--') return [args.slice(0, at), args.slice(at + 1)]
    // Слитно: -itp 80:80. Значение забирает последняя буква.
    at += takes.has(word) || (/^-[a-z]{2,}$/.test(word) && takes.has(`-${word.at(-1)}`) && [...word.slice(1, -1)].every((letter) => !takes.has(`-${letter}`))) ? 2 : 1
  }
  return [args.slice(0, at), args.slice(at)]
}

const RUN = DOCKER.sub!.run!
export const HELP = (verb: string) => `\nRun 'docker ${verb} --help' for more information\n`
/** Ошибки docker run и docker exec печатает сам клиент, поэтому впереди его имя. */
const clientError = (text: string, code = 125): Result => ({ err: `docker: ${text}\n${HELP('run')}`, code })
/** Мало слов: что именно нужно и как это пишут. */
export const needs = (verb: string, usage: string, count = 1, least = true): Result => ({ err: `docker: 'docker ${verb}' requires ${least ? 'at least ' : ''}${count} argument${count > 1 ? 's' : ''}\n\nUsage:  docker ${verb} ${usage}\n${HELP(verb)}`, code: 1 })

/** 8080:80, 127.0.0.1:8080:80, 80. Строка - ошибка. */
export function parsePort(text: string): Container['ports'][number] | string {
  const [, ip, host, inner = '', proto = 'tcp'] = /^(?:(?:([\d.]+):)?(\d*):)?(\d+)(?:\/(tcp|udp))?$/.exec(text) ?? []
  if (!inner) return `invalid containerPort: ${text.split(':').at(-1)}`
  if (proto === 'udp') return 'тренажёр: порты UDP здесь не пробросить'
  if (Number(inner) > 65_535 || Number(host ?? 0) > 65_535) return `invalid hostPort: ${host}`
  // Слева пусто - Docker возьмёт свободный порт из верхних.
  return { ip: ip ?? '0.0.0.0', host: host ? Number(host) : 32_768 + (Number(inner) % 1000), inner: Number(inner) }
}

/** том:/путь, /папка:/путь:ro, /путь. Со слешем слева - папка сервера, без слеша - имя тома. */
export function parseMount(m: Machine, text: string): Mount | { loose: string } | { error: string } {
  const parts = text.split(':')
  if (parts.length === 1) return text.startsWith('/') ? { loose: text } : { error: `invalid volume specification: '${text}'` }
  const [from = '', to = '', mode = ''] = parts
  if (!to.startsWith('/')) return { error: `invalid volume specification: '${text}': invalid mount config for type "volume": invalid mount path: '${to}' mount path must be absolute` }
  const readonly = mode.split(',').includes('ro')
  const clean = to.length > 1 ? to.replace(/\/$/, '') : to
  if (/^[./~]/.test(from)) return { kind: 'bind', from: absolute(m, from), to: clean, readonly }
  if (!/^[a-zA-Z0-9][\w.-]*$/.test(from)) return { error: `create ${from}: "${from}" includes invalid characters for a local volume name, only "[a-zA-Z0-9][a-zA-Z0-9_.-]" are allowed. If you intended to pass a host directory, use absolute path` }
  return { kind: 'volume', from, to: clean, readonly }
}

export const parseMemory = (text: string): number => {
  const [, count = '0', unit = 'b'] = /^(\d+(?:\.\d+)?)\s*([bkmg])?b?$/i.exec(text) ?? []
  return (Number(count) * { b: 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 }[unit.toLowerCase() as 'b']) / 1024 ** 2
}

const RESTARTS = ['no', 'always', 'unless-stopped', 'on-failure']

/** Переменные из -e и --env-file. Имя без значения берётся из твоей оболочки. Кавычки в файле docker run оставляет как есть. */
function envFrom(ctx: Ctx, opts: Opts): { env: Record<string, string> } | { wrong: Result } {
  const env: Record<string, string> = {}
  for (const path of opts.all('--env-file')) {
    const file = readFile(ctx.m, path, ctx.user)
    if (isError(file)) return { wrong: clientError(`open ${path}: ${FS_TEXT[file].toLowerCase()}`) }
    for (const line of file.text.split('\n')) {
      const cut = line.indexOf('=')
      if (line.trim() && !line.trim().startsWith('#') && cut > 0) env[line.slice(0, cut).trim()] = line.slice(cut + 1)
    }
  }
  for (const pair of opts.all('-e', '--env')) {
    const cut = pair.indexOf('=')
    if (cut > 0) env[pair.slice(0, cut)] = pair.slice(cut + 1)
    else if (ctx.env[pair] !== undefined) env[pair] = ctx.env[pair]!
  }
  return { env }
}

/** Прочитать ключи docker run. */
function specOf(ctx: Ctx, opts: Opts, image: string, cmd: string[]): Spec | Result {
  const got = envFrom(ctx, opts)
  if ('wrong' in got) return got.wrong
  const ports: Container['ports'] = []
  for (const text of opts.all('-p', '--publish')) {
    const port = parsePort(text)
    if (typeof port === 'string') return port.startsWith('тренажёр') ? { err: `${port}\n`, code: 1 } : clientError(port)
    ports.push(port)
  }
  const mounts: Mount[] = []
  const loose: string[] = []
  for (const text of opts.all('-v', '--volume')) {
    const mount = parseMount(ctx.m, text)
    if ('error' in mount) return clientError(`Error response from daemon: ${mount.error}`)
    if ('loose' in mount) loose.push(mount.loose)
    else mounts.push(mount)
  }
  const [restart = 'no'] = (opts.get('--restart') ?? 'no').split(':')
  if (!RESTARTS.includes(restart)) return clientError(`Error response from daemon: invalid restart policy: unknown policy '${restart}'; use one of 'no', 'always', 'on-failure', or 'unless-stopped'`)
  if (opts.has('--rm') && restart !== 'no') return clientError('conflicting options: cannot specify both --restart and --rm')
  const memory = opts.get('-m', '--memory')
  const memLimit = memory ? parseMemory(memory) : 0
  if (memory && memLimit < 6) return clientError('Error response from daemon: Minimum memory limit allowed is 6MB')
  const network = opts.get('--network') ?? 'bridge'
  return {
    image, cmd, env: got.env, ports, mounts, loose, restart: restart as Container['restart'], memLimit,
    name: opts.get('--name'), networks: [network === 'default' ? 'bridge' : network], aliases: opts.all('--network-alias'), autoRemove: opts.has('--rm') && opts.has('-d', '--detach'), init: opts.has('--init'),
    ...(opts.has('-u', '--user') && { user: opts.get('-u', '--user') }), ...(opts.has('-w') && { workdir: opts.get('-w') }), ...(opts.has('--entrypoint') && { entrypoint: [opts.get('--entrypoint')!].filter(Boolean) }),
  }
}

const isSpec = (value: Spec | Result): value is Spec => 'image' in value

export function run(ctx: Ctx): Result {
  const [head, [image, ...cmd]] = splitHead(ctx.args, RUN)
  const opts = parseArgs({ name: 'docker run', args: head }, RUN)
  if (isResult(opts)) return opts
  if (!image) return needs('run', '[OPTIONS] IMAGE [COMMAND] [ARG...]')
  const spec = specOf(ctx, opts, image, cmd)
  if (!isSpec(spec)) return spec
  let { m } = ctx
  let err = ''
  if (!findImage(m, image)) {
    err = `Unable to find image '${/:[^/]+$/.test(image) ? image : `${image}:latest`}' locally\n`
    const got = pull(m, image)
    if (!got.m) return { m, err: err + (got.note ? `тренажёр: ${got.note}\n` : `docker: Error response from daemon: ${got.error}\n${HELP('run')}`), code: 125 }
    m = got.m
    err += got.text
  }
  const network = spec.networks![0]!
  if (spec.aliases!.length > 0 && network === 'bridge') return { ...clientError('Error response from daemon: invalid config for network bridge: invalid endpoint settings:\nnetwork-scoped aliases are only supported for user-defined networks'), m }
  const made = create(m, spec)
  if ('error' in made) return { m, err: `${err}docker: Error response from daemon: ${made.error}\n${HELP('run')}`, code: 125 }
  const { m: next, error } = launch(made.m, made.id)
  const detached = opts.has('-d', '--detach')
  // Контейнер уже создан, поэтому номер успевает напечататься, даже если запуск не удался.
  const printed = detached ? `${made.id}\n` : ''
  if (error) {
    const text = `docker: ${error.text.startsWith('тренажёр') ? '' : 'Error response from daemon: '}${error.text}\n${HELP('run')}`
    return ctx.tty ? { m: next, err: err + printed + text, code: error.code } : { m: next, out: printed, err: err + text, code: error.code }
  }
  if (detached) return { m: next, out: printed, err }
  const shown = attach(next, made.id, err, opts.has('-i', '--interactive') && opts.has('-t', '--tty'), ctx.tty)
  return opts.has('--rm') ? { ...shown, m: remove(shown.m, made.id, true) } : shown
}

const SHELLS = /(^|\/)(ba|a)?sh$/

/** Без -d терминал занят программой: видно всё, что она пишет, пока не нажмёшь Ctrl+C. */
function attach(m: Machine, id: string, head: string, talks: boolean, screen: boolean): Result & { m: Machine } {
  const c = containerById(m, id)!
  // На экране вывод и ошибки идут вперемешку, как были написаны; в трубу и в файл попадает только вывод.
  const text = (wanted: boolean) => c.log.filter((line) => screen || line.err === wanted).map((line) => `${line.text}\n`).join('')
  const err = head + (screen ? '' : text(true))
  if (c.state !== 'running') {
    const [program = ''] = c.argv
    const prompt = SHELLS.test(program) ? `${program.includes('bash') ? `root@${id.slice(0, 12)}:${c.workdir}# ` : `${c.workdir} # `}exit\n` : ''
    const note = talks && c.argv.length === 1 && c.exitCode === 0 ? `${prompt}тренажёр: в настоящем терминале здесь начался бы разговор с ${program} внутри контейнера. Тут отдавай команду сразу: docker run --rm ${c.image} ls /\n` : ''
    return { m, err, out: text(false) + note, code: c.exitCode }
  }
  const gone = stop(m, id)
  return { m: gone, err, out: `${text(false)}^C\nтренажёр: без -d программа держала бы терминал, пока не нажмёшь Ctrl+C. Контейнер после этого останавливается\n`, code: 0 }
}
