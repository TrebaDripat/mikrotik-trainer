import type { Manual } from '@/shared/bench/types'
import { isResult, parseArgs, type Opts } from '../args'
import { allowed, find, isError } from '../fs'
import { isUp, startUnit } from '../systemd'
import type { Command, Ctx, Machine, Result } from '../types'
import { build } from './build'
import { composeCommand, serviceNames } from './compose/command'
import { cp, exec, killCommand, logs, port, ps, restartCommand, rmCommand, startCommand, stats, stopCommand } from './containers'
import { tick } from './engine'
import { historyCommand, imagesCommand, pullCommand, pushCommand, rmiCommand, tagCommand } from './images'
import { inspect } from './inspect'
import { DOCKER, helpText } from './manual'
import { cachePrune, containerPrune, imagePrune, networkVerbs, systemVerbs, volumeVerbs } from './resources'
import { needs, run, splitHead } from './run-command'
import { dockerOf } from './state'
import { binary } from './text'
import { KERNEL } from './tools'

export const topic = 'Контейнеры'
export const DOCKER_VERSION = '29.10.2'

/** Клиент docker сам ничего не умеет: он просит сервис Docker через файл-сокет. Отсюда три разные ошибки. */
function connect({ m, user }: Ctx): Machine | Result {
  const socket = find(m, '/run/docker.sock', user)
  if (isError(socket)) return { err: 'failed to connect to the docker API at unix:///var/run/docker.sock; check if the path is correct and if the daemon is running: dial unix /var/run/docker.sock: connect: no such file or directory\n', code: 1 }
  if (!allowed(m, user, socket.node, 'w')) return { err: 'permission denied while trying to connect to the docker API at unix:///var/run/docker.sock\n', code: 1 }
  if (isUp(m, 'docker')) return tick(m)
  // Остановили один docker.service - первый же запрос через docker.socket поднимет его снова.
  if (m.units['docker.socket']?.active === 'active') return tick(startUnit(m, 'docker').m)
  return { err: 'Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?\n', code: 1 }
}
const isMachine = (value: Machine | Result): value is Machine => 'disk' in value

const buildCommand = (ctx: Ctx, opts: Opts): Result => {
  const tags = opts.all('-t', '--tag')
  const args = Object.fromEntries(opts.all('--build-arg').map((pair) => [pair.split('=')[0]!, pair.split('=').slice(1).join('=')]))
  // Ход сборки идёт в поток ошибок: стрелка > его не забирает, и вид остаётся как на экране.
  const plain = opts.get('--progress') === 'plain' || !(ctx.errTty ?? ctx.tty)
  const done = build(ctx.m, { context: opts.rest[0]!, file: opts.get('-f', '--file'), tags: tags.map((tag) => (/:[^/]+$/.test(tag) ? tag : `${tag}:latest`)), args, noCache: opts.has('--no-cache'), target: opts.get('--target'), user: ctx.user }, plain)
  return { m: done.m, err: done.text, code: done.image ? 0 : 1 }
}

interface Verb {
  run: (ctx: Ctx, opts: Opts) => Result
  /** Сколько слов обязательно и как это пишут целиком. */
  least?: [count: number, usage: string, exact?: true]
}
const some = '[OPTIONS] CONTAINER [CONTAINER...]'
const VERBS: Record<string, Verb> = {
  ps: { run: ps },
  logs: { run: logs, least: [1, '[OPTIONS] CONTAINER', true] },
  stop: { run: stopCommand, least: [1, some] },
  start: { run: startCommand, least: [1, some] },
  restart: { run: restartCommand, least: [1, some] },
  kill: { run: killCommand, least: [1, some] },
  rm: { run: rmCommand, least: [1, some] },
  inspect: { run: inspect('any'), least: [1, '[OPTIONS] NAME|ID [NAME|ID...]'] },
  stats: { run: stats },
  port: { run: port, least: [1, 'CONTAINER [PRIVATE_PORT[/PROTO]]'] },
  cp: { run: cp, least: [2, '[OPTIONS] CONTAINER:SRC_PATH DEST_PATH|-', true] },
  images: { run: imagesCommand },
  pull: { run: pullCommand, least: [1, '[OPTIONS] NAME[:TAG|@DIGEST]', true] },
  push: { run: pushCommand, least: [1, '[OPTIONS] NAME[:TAG]', true] },
  tag: { run: tagCommand, least: [2, 'SOURCE_IMAGE[:TAG] TARGET_IMAGE[:TAG]', true] },
  rmi: { run: rmiCommand, least: [1, '[OPTIONS] IMAGE [IMAGE...]'] },
  history: { run: historyCommand, least: [1, '[OPTIONS] IMAGE', true] },
  build: { run: buildCommand, least: [1, '[OPTIONS] PATH | URL | -', true] },
}
const pick = (names: string, extra: Record<string, Verb> = {}): Record<string, Verb> => ({ ...Object.fromEntries(names.split(' ').map((name) => [name, VERBS[name]!])), ...extra })
const plainVerbs = (verbs: Record<string, (ctx: Ctx, opts: Opts) => Result>, least: string[]): Record<string, Verb> => Object.fromEntries(Object.entries(verbs).map(([name, action]) => [name, { run: action, ...(least.includes(name) && { least: [name === 'connect' || name === 'disconnect' ? 2 : 1, 'NAME'] as [number, string] }) }]))

/** Подкоманды второго уровня: docker volume ls, docker image prune. */
const GROUPS: Record<string, Record<string, Verb>> = {
  image: pick('pull push tag history build', { ls: VERBS.images!, rm: VERBS.rmi!, inspect: { run: inspect('image'), least: [1, '[OPTIONS] IMAGE [IMAGE...]'] }, prune: { run: imagePrune } }),
  container: pick('logs stop start restart rm inspect stats', { ls: VERBS.ps!, prune: { run: containerPrune } }),
  volume: plainVerbs({ ...volumeVerbs, inspect: inspect('volume') }, ['rm', 'inspect']),
  network: plainVerbs({ ...networkVerbs, inspect: inspect('network') }, ['create', 'rm', 'inspect', 'connect', 'disconnect']),
  system: plainVerbs(systemVerbs, []),
  builder: plainVerbs({ prune: cachePrune }, []),
}

/** Есть в настоящем Docker, нет здесь. */
const ELSE = 'attach commit create diff events export import load save rename top unpause pause update wait search logout context plugin swarm service stack node secret config scout init buildx manifest trust sbom model debug ai mcp'.split(' ')

function invoke(ctx: Ctx, path: string, manual: Manual, { run: action, least }: Verb): Result {
  const opts = parseArgs({ name: `docker ${path}`, args: ctx.args }, manual)
  if (isResult(opts)) return opts
  if (least && opts.rest.length < least[0]) return needs(path === 'build' ? 'buildx build' : path, least[1], least[0], !least[2])
  return action(ctx, opts)
}

const VERSION = `Client:\n Version:           ${DOCKER_VERSION}\n OS/Arch:           linux/amd64\n`

function info(m: Machine): Result {
  const { containers, images } = dockerOf(m)
  const count = (state: string) => containers.filter((item) => item.state === state).length
  return { out: `Client:\n Version:    ${DOCKER_VERSION}\n\nServer:\n Containers: ${containers.length}\n  Running: ${count('running') + count('restarting')}\n  Paused: 0\n  Stopped: ${count('exited') + count('created')}\n Images: ${images.length}\n Server Version: ${DOCKER_VERSION}\n Storage Driver: overlayfs\n Logging Driver: json-file\n Cgroup Version: 2\n Kernel Version: ${KERNEL}\n Operating System: Ubuntu 24.04.4 LTS\n CPUs: ${m.cpus}\n Total Memory: ${binary(m.memTotal * 1024 ** 2)}\n Name: ${m.host}\n Docker Root Dir: /var/lib/docker\n` }
}

function runDocker(ctx: Ctx): Result {
  const [verb, ...args] = ctx.args
  if (!verb || verb === '--help' || verb === 'help') return { out: 'Usage:  docker [OPTIONS] COMMAND\n\nA self-sufficient runtime for containers\n\nтренажёр: что работает здесь, покажет man docker\n' }
  if (verb === '--version' || verb === '-v') return { out: `Docker version ${DOCKER_VERSION}\n` }
  if (verb === 'login') return { err: `тренажёр: входить здесь некуда, и пароли набирать не нужно. На работе docker login ${args.find((word) => !word.startsWith('-')) ?? 'registry.shop.example'} спросил бы имя и пароль или токен и запомнил бы вход\n`, code: 1 }
  if (verb === 'compose' && args[0] === 'version') return composeCommand({ ...ctx, args })
  const known = DOCKER.sub![verb]
  if (!known) return ELSE.includes(verb) ? { err: `тренажёр: docker ${verb} здесь нет, в настоящем Docker есть\n`, code: 1 } : { err: `docker: unknown command: docker ${verb}\n\nRun 'docker --help' for more information\n`, code: 1 }

  const m = connect(ctx)
  if (!isMachine(m)) return verb === 'version' ? { ...m, out: `${VERSION}` } : m
  const inner: Ctx = { ...ctx, m, args }
  // Время Docker идёт и тогда, когда команда ничего не поменяла.
  const keep = (result: Result): Result => ({ ...result, m: result.m ?? m })
  if (verb === 'version') return args[0]?.startsWith('--format') ? { out: `${DOCKER_VERSION}\n` } : { out: `${VERSION}\nServer:\n Engine:\n  Version:          ${DOCKER_VERSION}\n  OS/Arch:          linux/amd64\n` }
  if (verb === 'info') return keep(info(m))
  if (verb === 'compose') return keep(composeCommand(inner))
  const second = GROUPS[verb]
  if (second && (args.length === 0 || args[0] === '--help')) return { m, out: helpText(verb, known, 'COMMAND') }
  const [name, words, manual, path] = second ? [args[0] ?? '', args.slice(1), known.sub?.[args[0] ?? ''], `${verb} ${args[0]}`] : [verb, args, known, verb]
  if (manual && splitHead(words, manual)[0].includes('--help')) return { m, out: helpText(path, manual, (second ? second[name] : VERBS[name])?.least?.[1] ?? { run: '[OPTIONS] IMAGE [COMMAND] [ARG...]', exec: '[OPTIONS] CONTAINER COMMAND [ARG...]' }[name]) }
  if (name === 'run') return keep(run({ ...inner, args: words }))
  if (name === 'exec') return keep(exec({ ...inner, args: words }))
  const action = second ? second[name] : VERBS[name]
  if (!action || !manual) return { m, err: `тренажёр: docker ${verb} здесь умеет ${Object.keys(second ?? {}).join(', ')}\n`, code: 1 }
  return keep(invoke({ ...inner, args: words }, path, manual, action))
}

const ABOUT_IMAGES = /^(run|rmi|tag|history|push|pull|image)$/
const ABOUT_CONTAINERS = /^(logs|exec|stop|start|restart|kill|rm|inspect|stats|port|container|cp)$/

export const commands: Record<string, Command> = {
  docker: {
    pkg: 'docker.io',
    manual: DOCKER,
    run: runDocker,
    complete: (m, words) => {
      const [verb = '', second = ''] = words
      const state = dockerOf(m)
      const subs = words.length === 1 ? Object.keys(DOCKER.sub?.[verb]?.sub ?? {}) : []
      if (verb === 'compose') return [...subs, ...(words.length > 1 ? serviceNames(m) : [])]
      if (verb === 'volume') return [...subs, ...(second ? state.volumes.map((item) => item.name) : [])]
      if (verb === 'network') return [...subs, ...(second ? [...state.networks.map((item) => item.name), ...state.containers.map((item) => item.name)] : [])]
      return [...subs, ...(ABOUT_CONTAINERS.test(verb) ? state.containers.map((item) => item.name) : []), ...(ABOUT_IMAGES.test(verb) ? state.images.flatMap((item) => item.tags) : [])]
    },
  },
}
