import { SHOP } from '@/core/shell/shop'
import type { Result } from '@/core/shell/types'
import { tokenize } from '@/shared/bench/tokens'
import { isAlive, matches, nodeOf } from '../draft'
import type { Reply } from '../images'
import { tick } from '../tick'
import type { Cluster, Pod } from '../types'
import { askPod, askService, readyOf, travel } from '../visit'
import { absent, picker, refuse, reply, targetsOf, type Call } from './call'

/** Заглянуть внутрь пода: журнал, команда внутри, дорога с ноутбука. */

/** Поды под именем pod/имя, deployment/имя или service/имя. */
function podsFor(c: Cluster, word: string): Pod[] | string {
  const targets = targetsOf(word.includes('/') ? [word] : ['pods', word])
  if (typeof targets === 'string') return targets
  const { info, name } = targets[0]!
  if (info.id === 'pods') return c.pods.filter((pod) => pod.name === name)
  const selector = info.id === 'deployments' ? c.deployments.find((dep) => dep.name === name)?.selector : info.id === 'services' ? c.services.find((item) => item.name === name)?.selector : undefined
  if (!selector) return info.id === 'deployments' || info.id === 'services' ? absent(info, name ?? '') : `тренажёр: здесь подходят pod, deployment и service\n`
  // Из нескольких берут того, кто уже работает.
  return c.pods.filter((pod) => pod.deletedAt === null && matches(pod.labels, selector)).sort((a, b) => Number(b.ready) - Number(a.ready) || Number(b.running) - Number(a.running) || a.created - b.created)
}

/** Kubelet на узле пода не отвечает: журнал и команды идут через него. */
const unreachable = (c: Cluster, pod: Pod, path: string) => {
  const node = nodeOf(c, pod)
  return node && !isAlive(c, node) ? `Get "https://${node.ip}:10250/${path}/default/${pod.name}/${pod.spec.name}": dial tcp ${node.ip}:10250: connect: no route to host` : null
}

/** Почему журнала ещё нет - теми же словами, что сервер. */
const WAITS: Record<string, string> = { ErrImagePull: "image can't be pulled", ImagePullBackOff: 'trying and failing to pull image' }

function logOf(c: Cluster, pod: Pod, previous: boolean): string[] | string {
  const bad = (text: string) => `Error from server (BadRequest): ${text}\n`
  const silent = unreachable(c, pod, 'containerLogs')
  if (silent) return `Error from server: ${silent}\n`
  if (pod.node === null) return bad(`pod ${pod.name} does not have a host assigned`)
  if (previous) return pod.last ? pod.previousLog : bad(`previous terminated container "${pod.spec.name}" in pod "${pod.name}" not found`)
  if (pod.startedAt === null) return bad(`container "${pod.spec.name}" in pod "${pod.name}" is waiting to start: ${WAITS[pod.waiting ?? ''] ?? pod.waiting ?? 'ContainerCreating'}`)
  return pod.log
}

const FOLLOW = 15

export function logs(call: Call): Result {
  const { c, opts, words } = call
  const label = opts.get('-l', '--selector')
  const previous = opts.has('-p', '--previous')
  const [word, own] = words
  if (!word && label === undefined) return refuse(call, "error: expected 'logs [-f] [-p] (POD | TYPE/NAME) [-c CONTAINER]'.\nPOD or TYPE/NAME is a required argument for the logs command\nSee 'kubectl logs -h' for help and examples\n")
  let pods: Pod[]
  /** Из скольких подов выбрали этот. */
  let choice = ''
  if (label !== undefined) {
    pods = c.pods.filter((pod) => picker(label)(pod.labels))
    if (pods.length === 0) return reply(call, { err: 'No resources found in default namespace.\n' })
  } else {
    const found = podsFor(c, word!)
    if (typeof found === 'string') return refuse(call, found)
    if (found.length === 0) return refuse(call, `error: error from server (NotFound): pods "${word!.split('/').at(-1)}" not found in namespace "default"\n`)
    if (found.length > 1) choice = `Found ${found.length} pods, using pod/${found[0]!.name}\n`
    pods = found.slice(0, 1)
    const container = opts.get('-c', '--container') ?? own
    if (container && container !== pods[0]!.spec.name) return refuse(call, `error: container ${container} is not valid for pod ${pods[0]!.name} out of: ${pods[0]!.spec.name}\n`)
  }
  // По метке берут десять последних строк с каждого пода, если не просят иначе.
  const tail = Number(opts.get('--tail') ?? (label === undefined ? -1 : 10))
  const last = (lines: string[]) => (tail < 0 ? lines : tail === 0 ? [] : lines.slice(-tail))
  let out = ''
  for (const pod of pods) {
    const lines = logOf(c, pod, previous)
    if (typeof lines === 'string') return refuse(call, choice + lines)
    out += last(lines).map((line) => `${line}\n`).join('')
  }
  if (!opts.has('-f', '--follow') || previous) return reply(call, { said: [['err', choice], ['out', out]] })
  // Показываем, что допишется за ближайшие секунды, и возвращаем терминал.
  const later = tick(c, FOLLOW * 1000)
  for (const pod of pods) {
    const now = later.pods.find((item) => item.name === pod.name)
    const fresh = now && now.startedAt === pod.startedAt ? now.log.slice(now.log.lastIndexOf(pod.log.at(-1) ?? '') + 1) : []
    out += fresh.map((line) => `${line}\n`).join('')
  }
  return reply(call, { c: later, said: [['err', choice], ['out', `${out}^C\nтренажёр: logs -f ждёт новых строк, пока не нажмёшь Ctrl+C. Показаны ${FOLLOW} секунд\n`]] })
}

// ---------- exec ----------

interface Said {
  out?: string
  err?: string
  code?: number
}

/** Кого спросили по имени внутри кластера. null - такого имени DNS не знает. */
function askHost(c: Cluster, pod: Pod, host: string, port: number, path: string, method: string): Reply | 'refused' | 'timeout' | null {
  if (host === 'localhost' || host === '127.0.0.1' || host === pod.ip) return askPod(c, pod, port, path, method)
  const other = c.pods.find((item) => item.ip === host && item.deletedAt === null)
  if (other) return askPod(c, other, port, path, method)
  const name = host.replace(/\.default(\.svc(\.cluster\.local)?)?$/, '')
  const service = c.services.find((item) => item.name === name || item.clusterIp === host)
  // У адреса сервиса открыт только его собственный порт, остальные молчат.
  if (service) return service.port === port ? askService(c, service, path, method).answer : 'timeout'
  if (host === SHOP.domain) {
    const { visit, body } = travel(c, path, method)
    return visit.status === null ? 'timeout' : { status: visit.status, body, log: [] }
  }
  return /^\d+(\.\d+){3}$/.test(host) ? 'timeout' : null
}

const TITLES: Record<number, string> = { 200: 'OK', 201: 'Created', 404: 'Not Found', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable' }

function curl(c: Cluster, pod: Pod, args: string[]): Said {
  const values: Record<string, string> = {}
  const flags = new Set<string>()
  let url = ''
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!
    if (/^(-o|-w|-X|-H|-d|-m|--max-time|--connect-timeout)$/.test(word)) values[word] = args[++at] ?? ''
    else if (/^-[sSiIvLfk]+$/.test(word)) for (const letter of word.slice(1)) flags.add(letter)
    else if (word.startsWith('-')) return { err: `тренажёр: curl внутри пода здесь не знает ключ ${word}\n`, code: 2 }
    else url = word
  }
  const [, scheme = 'http', host, given, path = '/'] = /^(?:(https?):\/\/)?([^:/]+)(?::(\d+))?(\/.*)?$/.exec(url) ?? []
  if (!host) return { err: "curl: (2) no URL specified\ncurl: try 'curl --help' or 'curl --manual' for more information\n", code: 2 }
  const port = Number(given ?? (scheme === 'https' ? 443 : 80))
  const method = values['-X'] ?? (values['-d'] === undefined ? 'GET' : 'POST')
  const answer = askHost(c, pod, host, port, path, method)
  const quiet = flags.has('s') && !flags.has('S')
  const fail = (code: number, text: string): Said => ({ out: values['-w']?.replaceAll('%{http_code}', '000').replaceAll('\\n', '\n'), err: quiet ? '' : `curl: (${code}) ${text}\n`, code })
  if (answer === null) return fail(6, `Could not resolve host: ${host}`)
  if (answer === 'refused') return fail(7, `Failed to connect to ${host} port ${port} after 1 ms: Couldn't connect to server`)
  if (answer === 'timeout') return fail(28, values['-m'] || values['--max-time'] ? `Connection timed out after ${Number(values['-m'] ?? values['--max-time']) * 1000 + 1} milliseconds` : `Failed to connect to ${host} port ${port} after 130999 ms: Couldn't connect to server`)
  if (flags.has('f') && answer.status >= 400) return fail(22, `The requested URL returned error: ${answer.status}`)
  const head = `HTTP/1.1 ${answer.status} ${TITLES[answer.status] ?? ''}\nDate: ${new Date(c.now).toUTCString()}\nContent-Length: ${new TextEncoder().encode(answer.body).length}\n\n`
  const body = values['-o'] !== undefined ? '' : flags.has('I') ? head : (flags.has('i') || flags.has('v') ? head : '') + answer.body
  const out = body + (values['-w'] ?? '').replaceAll('%{http_code}', String(answer.status)).replaceAll('\\n', '\n')
  return { out: out && !out.endsWith('\n') ? `${out}\n` : out }
}

/** Переменные, которые видит программа: свои и те, что добавляет кластер. */
const envOf = (pod: Pod): Record<string, string> => ({ PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin', HOSTNAME: pod.name, ...pod.env, KUBERNETES_SERVICE_HOST: '10.96.0.1', KUBERNETES_SERVICE_PORT: '443', HOME: '/root' })

const TOOLS = 'env, printenv, echo, hostname и curl'

function inner(c: Cluster, pod: Pod, argv: string[]): Said {
  const [name = '', ...args] = argv
  const env = envOf(pod)
  if (name === 'env' || (name === 'printenv' && args.length === 0)) return { out: Object.entries(env).map((pair) => `${pair.join('=')}\n`).join('') }
  if (name === 'printenv') return env[args[0]!] === undefined ? { code: 1 } : { out: `${env[args[0]!]}\n` }
  if (name === 'hostname') return { out: `${args[0] === '-i' ? pod.ip : pod.name}\n` }
  if (name === 'echo') return { out: `${args.join(' ')}\n` }
  if (name === 'curl') return curl(c, pod, args)
  if (/^(sh|bash|\/bin\/(ba)?sh)$/.test(name) && args[0] === '-c' && args[1]) {
    const line = args[1].replace(/\$\{?(\w+)\}?/g, (_, key: string) => env[key] ?? '')
    const { tokens } = tokenize(line)
    return tokens.some((token) => token.kind === 'op') ? { err: 'тренажёр: внутри пода здесь выполняется только одна простая команда\n', code: 2 } : inner(c, pod, tokens.flatMap((token) => (token.kind === 'word' ? [token.pieces.map((piece) => piece.text).join('')] : [])))
  }
  if (/^(sh|bash|\/bin\/(ba)?sh)$/.test(name)) return { err: `тренажёр: остаться внутри пода здесь нельзя, но команду выполнить можно: kubectl exec ${pod.name} -- env\n`, code: 1 }
  return { err: `тренажёр: внутри пода здесь работают ${TOOLS}\n`, code: 126 }
}

export function exec(call: Call): Result {
  const { c, words, tail } = call
  const [word, ...rest] = words
  if (!word) return refuse(call, 'error: pod, type/name or --filename must be specified\n')
  if (rest.length > 0) return refuse(call, "error: exec [POD] [COMMAND] is not supported anymore. Use exec [POD] -- [COMMAND] instead\nSee 'kubectl exec -h' for help and examples\n")
  if (!tail || tail.length === 0) return refuse(call, "error: you must specify at least one command for the container\n")
  const found = podsFor(c, word)
  if (typeof found === 'string') return refuse(call, found)
  const [pod] = found
  if (!pod) return refuse(call, `Error from server (NotFound): pods "${word.split('/').at(-1)}" not found\n`)
  const silent = unreachable(c, pod, 'exec')
  if (silent) return refuse(call, `Error from server: ${silent}\n`)
  if (pod.node === null) return refuse(call, `Error from server (BadRequest): pod ${pod.name} does not have a host assigned\n`)
  if (!pod.running) return refuse(call, `error: Internal error occurred: unable to upgrade connection: container not found ("${pod.spec.name}")\n`)
  const { out, err = '', code = 0 } = inner(c, pod, tail)
  return reply(call, { out, err: code !== 0 && !err.startsWith('тренажёр') ? `${err}command terminated with exit code ${code}\n` : err, code })
}

// ---------- port-forward ----------

export function portForward(call: Call): Result {
  const { c, words } = call
  const [word, ports] = words
  if (!word || !ports) return refuse(call, 'error: TYPE/NAME and list of ports are required for port-forward\nSee \'kubectl port-forward -h\' for help and examples\n')
  const [local = '', remote = local] = ports.split(':')
  const service = /^(service|services|svc)\//.test(word) ? c.services.find((item) => item.name === word.split('/')[1]) : undefined
  const found = podsFor(c, word)
  if (typeof found === 'string') return refuse(call, found)
  if (service && service.port !== Number(remote)) return refuse(call, `error: Service ${service.name} does not have a service port ${remote}\n`)
  const [pod] = found
  if (!pod) return refuse(call, service ? `тренажёр: за сервисом ${service.name} нет ни одного пода, вести некуда\n` : `Error from server (NotFound): pods "${word.split('/').at(-1)}" not found\n`)
  if (!pod.running) return refuse(call, `error: unable to forward port because pod is not running. Current status=${pod.phase}\n`)
  // Справа порт пода: сервис здесь помог только найти его.
  const inside = service ? (readyOf(c, service).find((item) => item.pod === pod)?.port ?? service.targetPort) : Number(remote)
  const answer = askPod(c, pod, inside, '/api/version')
  const says = typeof answer === 'string' ? 'соединение бы не открылось: этот порт в поде никто не слушает' : `curl localhost:${local}/api/version ответил бы: ${answer.status === 200 ? answer.body : answer.status}`
  return reply(call, { out: `Forwarding from 127.0.0.1:${local} -> ${inside}\nForwarding from [::1]:${local} -> ${inside}\nHandling connection for ${local}\n^C\nтренажёр: port-forward держит терминал, пока не нажмёшь Ctrl+C, и всё это время порт ${local} на ноутбуке ведёт в один под, ${pod.name}. Из второго окна ${says}\n` })
}
