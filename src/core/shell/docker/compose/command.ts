import { cyan } from '@/shared/bench/ansi'
import { isResult, parseArgs, type Opts } from '../../args'
import type { Ctx, Machine, Result } from '../../types'
import { commandOf, execIn, logsOf, portsOf, statusOf, waiting } from '../containers'
import { launch } from '../engine'
import { COMPOSE, helpText } from '../manual'
import { paintRows, type Row } from '../progress'
import { splitHead } from '../run-command'
import { imageName } from '../state'
import { pull } from '../images'
import { ago, columns } from '../text'
import { loadProject, isWrong, type Project } from './project'
import { buildAll, containersOf, down, pickServices, stopAll, up } from './up'
import { toYaml, type YamlMap } from './yaml'

/** docker compose: те же контейнеры, но целым проектом и по файлу. */

interface Call {
  ctx: Ctx
  /** Поток ошибок идёт на экран: туда Compose и пишет ход работы. */
  screen: boolean
  m: Machine
  project: Project
  opts: Opts
}
/** Ход работы Compose пишет в поток ошибок: ответ команды остаётся чистым. */
type Verb = (call: Call) => Result

const chosen = ({ m, project, opts }: Call, all = false) =>
  containersOf(m, project.name)
    .filter((c) => opts.rest.length === 0 || opts.rest.includes(c.service ?? ''))
    .filter((c) => all || c.state === 'running' || c.state === 'restarting')
    .sort((a, b) => (a.name < b.name ? -1 : 1))

const failed = (error: string) => (error === '' ? '' : `${error}\n`)

/** Имя без проекта, выровненное по самому длинному: db-1     | текст. */
function journal(call: Call, all: boolean, tty: boolean): { out: string; err: string } {
  const list = chosen(call, all)
  const label = (name: string) => name.replace(new RegExp(`^${call.project.name}-`), '')
  const width = Math.max(0, ...list.map((c) => label(c.name).length)) + 1
  const parts = list.map((c) => {
    const prefix = `${label(c.name).padEnd(width)} | `
    return logsOf(c.log, { tail: call.opts.get('--tail', '-n'), stamps: call.opts.has('-t'), tty: true, prefix: tty ? cyan(prefix) : prefix })
  })
  return { out: parts.map((part) => part.out).join(''), err: '' }
}

const VERBS: Record<string, Verb> = {
  up: ({ ctx, screen, m, project, opts }) => {
    const done = up(m, project, { names: opts.rest, build: opts.has('--build'), recreate: opts.has('--force-recreate'), alone: opts.has('--no-deps'), orphans: opts.has('--remove-orphans'), user: ctx.user, tty: screen })
    const err = done.text + paintRows('up', done.rows, screen)
    if (done.error !== undefined) return { m: done.m, err: err + failed(done.error), code: 1 }
    const lost = containersOf(done.m, project.name).filter((c) => !project.services.some((item) => item.name === c.service))
    const warn = lost.length > 0 ? `WARN[0000] Found orphan containers ([${lost.map((c) => c.name).join(' ')}]) for this project. If you removed or renamed this service in your compose file, you can run this command with the --remove-orphans flag to clean it up.\n` : ''
    if (opts.has('-d', '--detach', '--wait')) return { m: done.m, err: warn + err }
    const names = pickServices(project, opts.rest).map((item) => `${item.name}-1`).sort()
    const text = journal({ ctx, screen, m: done.m, project, opts }, true, ctx.tty).out
    const gone = stopAll(done.m, project, containersOf(done.m, project.name).filter((c) => c.state !== 'exited'), 'Stopped')
    return { m: gone.m, err, out: `Attaching to ${names.join(', ')}\n${text}^C\nGracefully stopping... (press Ctrl+C again to force)\nтренажёр: без -d Compose держит терминал и гасит магазин вместе с Ctrl+C. Чтобы остался работать, добавь -d\n` }
  },
  down: ({ screen, m, project, opts }) => {
    const done = down(m, project, opts.has('-v', '--volumes'))
    return done.rows.length === 0 ? { err: `Warning: No resource found to remove for project "${project.name}".\n` } : { m: done.m, err: paintRows('down', done.rows, screen) }
  },
  ps: (call) => {
    const list = chosen(call, call.opts.has('-a'))
    const { m } = call
    if (call.opts.has('-q')) return { out: list.map((c) => `${c.id}\n`).join('') }
    return { out: columns([['NAME', 'IMAGE', 'COMMAND', 'SERVICE', 'CREATED', 'STATUS', 'PORTS'], ...list.map((c) => [c.name, imageName(m, c), commandOf(c), c.service ?? '', ago(m.now - c.created), statusOf(m, c), portsOf(c)])]) }
  },
  logs: (call) => {
    const { out } = journal(call, true, call.ctx.tty)
    return { out: out + (call.opts.has('-f') ? waiting('docker compose logs') : '') }
  },
  restart: (call) => {
    const { m, project, screen } = call
    const list = chosen(call, true)
    const stopped = stopAll(m, project, list, 'Started')
    let now = stopped.m
    let error = ''
    for (const service of project.services) for (const c of list.filter((item) => item.service === service.name)) {
      const done = launch({ ...now, now: now.now + 200 }, c.id)
      now = done.m
      if (done.error) error += `Error response from daemon: ${done.error.text}\n`
    }
    return { m: now, err: paintRows('restart', stopped.rows, screen) + error, code: error ? 1 : 0 }
  },
  stop: (call) => {
    const done = stopAll(call.m, call.project, chosen(call), 'Stopped')
    return { m: done.m, err: paintRows('stop', done.rows, call.screen) }
  },
  start: (call) => {
    let now = call.m
    let error = ''
    const rows: Row[] = []
    for (const service of call.project.services) for (const c of chosen(call, true).filter((item) => item.service === service.name && item.state !== 'running')) {
      const done = launch({ ...now, now: now.now + 200 }, c.id)
      now = done.m
      rows.push({ kind: 'Container', name: c.name, status: done.error ? 'Error' : 'Started', seconds: 0.2, ...(done.error && { bad: true as const }) })
      if (done.error) error += `Error response from daemon: ${done.error.text}\n`
    }
    if (rows.length === 0 && containersOf(now, call.project.name).length === 0) return { err: 'service "' + (call.opts.rest[0] ?? call.project.services[0]!.name) + '" has no container to start\n', code: 1 }
    return { m: now, err: paintRows('start', rows, call.screen) + error, code: error ? 1 : 0 }
  },
  build: ({ ctx, screen, m, project, opts }) => {
    const services = pickServices(project, opts.rest, true)
    if (!services.some((item) => item.build)) return { err: 'No services to build\n' }
    const done = buildAll(m, services, ctx.user, opts.has('--no-cache'), screen)
    return { m: done.m, err: done.text + (done.error === undefined ? paintRows('build', done.rows, screen) : failed(done.error)), code: done.error === undefined ? 0 : 1 }
  },
  pull: ({ screen, m, project, opts }) => {
    let now = m
    let err = ''
    const rows: Row[] = []
    for (const service of pickServices(project, opts.rest, true)) {
      const got = pull(now, service.image)
      const skip = !got.m && service.build !== null
      rows.push({ kind: 'Image', name: service.image, status: got.m ? 'Pulled' : skip ? 'Skipped - Image can be built' : 'Error', seconds: got.m ? (got.m.now - now.now) / 1000 : 0.3, ...(!got.m && !skip && { bad: true as const }) })
      if (got.m) now = got.m
      else if (!skip) err += got.note ? `тренажёр: ${got.note}\n` : `Error response from daemon: ${got.error}\n`
    }
    return { m: now, err: paintRows('pull', rows, screen) + err, code: err ? 1 : 0 }
  },
  config: ({ project, opts }) => {
    if (opts.has('-q')) return {}
    if (opts.has('--services')) return { out: project.services.map((item) => `${item.name}\n`).join('') }
    return { out: toYaml(resolved(project)) }
  },
}

/** Файл в полном виде: ключи по алфавиту, пути целиком, переменные подставлены. Пароли здесь видны как есть. */
function resolved(project: Project): YamlMap {
  const keyOf = (list: Project['volumes'], name: string) => list.find((item) => item.name === name)?.key ?? name
  const services = [...project.services].sort((a, b) => (a.name < b.name ? -1 : 1)).map((item): [string, YamlMap] => [
    item.name,
    {
      ...(item.build && { build: { context: item.build.context, dockerfile: item.build.dockerfile ?? 'Dockerfile' } }),
      ...(item.cmd && { command: item.cmd }),
      ...(Object.keys(item.depends).length > 0 && { depends_on: Object.fromEntries(Object.entries(item.depends).map(([need, condition]) => [need, { condition, required: true }])) }),
      ...(Object.keys(item.env).length > 0 && { environment: Object.fromEntries(Object.entries(item.env).sort(([a], [b]) => (a < b ? -1 : 1))) }),
      ...(item.health && { healthcheck: { test: item.health.test[0] === 'sh' ? ['CMD-SHELL', item.health.test[2] ?? ''] : ['CMD', ...item.health.test], interval: `${item.health.interval}s`, retries: item.health.retries } }),
      image: item.image,
      networks: Object.fromEntries(item.networks.map((name) => [keyOf(project.networks, name), null])),
      ...(item.ports.length > 0 && { ports: item.ports.map((port) => ({ mode: 'ingress', ...(port.ip !== '0.0.0.0' && { host_ip: port.ip }), target: port.inner, published: String(port.host), protocol: 'tcp' })) }),
      ...(item.restart !== 'no' && { restart: item.restart }),
      ...(item.mounts.length > 0 && { volumes: item.mounts.map((mount) => ({ type: mount.kind, source: mount.kind === 'volume' ? keyOf(project.volumes, mount.from) : mount.from, target: mount.to, ...(mount.readonly && { read_only: true }) })) }),
    },
  ])
  const named = (list: Project['volumes']) => Object.fromEntries(list.map((item) => [item.key, { name: item.name, ...(item.external && { external: true }) }]))
  return { name: project.name, services: Object.fromEntries(services), networks: named(project.networks), ...(project.volumes.length > 0 && { volumes: named(project.volumes) }) }
}

function exec(ctx: Ctx, project: Project, opts: Opts, words: string[]): Result {
  const [service, ...command] = words
  if (!service || command.length === 0) return { err: "docker: 'docker compose exec' requires at least 2 arguments\n\nUsage:  docker compose exec [OPTIONS] SERVICE COMMAND [ARGS...]\n\nRun 'docker compose exec --help' for more information\n", code: 1 }
  if (!project.services.some((item) => item.name === service)) return { err: `no such service: ${service}\n`, code: 1 }
  const c = containersOf(ctx.m, project.name, service)[0]
  if (!c || (c.state !== 'running' && c.state !== 'restarting')) return { err: `service "${service}" is not running\n`, code: 1 }
  // Терминал Compose просит всегда, поэтому файл через «<» проходит только с -T.
  return execIn(ctx, c, command, opts, { input: true, screen: !opts.has('-T') })
}

/** Есть в настоящем Compose, нет здесь. */
const ELSE = ['run', 'top', 'images', 'port', 'cp', 'watch', 'ls', 'kill', 'rm', 'create', 'events', 'pause', 'unpause', 'scale', 'stats', 'wait', 'push', 'attach']

export function composeCommand(ctx: Ctx): Result {
  const [head, [verb, ...args]] = splitHead(ctx.args, COMPOSE)
  if (!verb || head.includes('--help')) return { out: helpText('compose', COMPOSE, '[OPTIONS] COMMAND') }
  const outer = parseArgs({ name: 'docker compose', args: head }, COMPOSE)
  if (isResult(outer)) return outer
  if (verb === 'version') return { out: 'Docker Compose version v5.8.1\n' }
  const manual = COMPOSE.sub![verb]
  if (!manual) return ELSE.includes(verb) ? { err: `тренажёр: docker compose ${verb} здесь нет, в настоящем Compose есть\n`, code: 1 } : { err: `unknown docker command: "compose ${verb}"\n`, code: 1 }
  if (splitHead(args, manual)[0].includes('--help')) return { out: helpText(`compose ${verb}`, manual) }
  const [own, words] = verb === 'exec' ? splitHead(args, manual) : [args, []]
  const opts = parseArgs({ name: `docker compose ${verb}`, args: own }, manual)
  if (isResult(opts)) return opts
  const project = loadProject(ctx.m, ctx.user, ctx.env, { file: outer.get('-f'), name: outer.get('-p') })
  if (isWrong(project)) return { err: `${project.error}\n`, code: project.code }
  const warnings = project.warnings.map((line) => `WARN[0000] ${line}\n`).join('')
  const strange = opts.rest.find((name) => !project.services.some((item) => item.name === name))
  const done = strange && verb !== 'exec' ? { err: `no such service: ${strange}\n`, code: 1 } : verb === 'exec' ? exec(ctx, project, opts, words) : VERBS[verb]!({ ctx, screen: ctx.errTty ?? ctx.tty, m: ctx.m, project, opts })
  return warnings ? { ...done, err: warnings + (done.err ?? '') } : done
}

/** Имена служб для клавиши Tab. */
export function serviceNames(m: Machine): string[] {
  const project = loadProject(m, m.user, {})
  return isWrong(project) ? [] : project.services.map((item) => item.name)
}
