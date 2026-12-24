import { INDEX_HTML } from '@/core/shell/machine'
import { answerApi, SHOP } from '@/core/shell/shop'
import { parts, two } from '@/core/shell/format'
import { fnv } from './names'
import type { ContainerSpec } from './types'

/** Реестр учебного кластера: какие образы в нём есть и как ведёт себя программа внутри. */
export interface Program {
  kind: 'api' | 'web' | 'nginx' | 'redis' | 'worker' | 'sleep' | 'shell'
  version: string
  /** Байты: столько качает узел. */
  size: number
  /** Какой порт слушает; null - никакого. */
  port: number | null
  /** Через сколько секунд после запуска начинает отвечать. */
  boot: number
  /** Без этих переменных падает при старте. */
  needs: string[]
  /** Сама заканчивается с этим кодом; null - работает, пока не остановят. */
  ends: number | null
  /** Каждый третий запрос заканчивается ошибкой 500. */
  flaky: boolean
  /** Миллиядра: в покое и на каждый запрос в секунду. */
  cpu: [number, number]
  /** МиБ: сразу после старта, когда кэш набран, и на каждый запрос в секунду. */
  mem: [number, number, number]
}

const program = (kind: Program['kind'], version: string, more: Partial<Program>): Program => ({ kind, version, size: 24_117_248, port: null, boot: 0, needs: [], ends: null, flaky: false, cpu: [1, 0], mem: [4, 6, 0], ...more })

const API_TAGS = ['1.4.1', '1.4.2', '1.5.0', '1.5.1', '1.5.2']

/** nginx:1.30 -> docker.io/library/nginx и 1.30. Без тега кластер подставляет latest. */
export function splitImage(image: string): { host: string; repo: string; tag: string } {
  const cut = image.lastIndexOf(':')
  const tagged = cut > image.lastIndexOf('/')
  const name = tagged ? image.slice(0, cut) : image
  const tag = tagged ? image.slice(cut + 1) : 'latest'
  const [first = '', ...rest] = name.split('/')
  // Имя сервера узнают по точке или двоеточию: иначе это Docker Hub.
  if (rest.length > 0 && /[.:]|^localhost$/.test(first)) return { host: first, repo: rest.join('/'), tag }
  return { host: 'docker.io', repo: rest.length > 0 ? name : `library/${name}`, tag }
}

export function programOf({ image, command }: Pick<ContainerSpec, 'image' | 'command'>): Program | null {
  const { host, repo, tag } = splitImage(image)
  const found = lookUp(host, repo, tag)
  return found && command?.some((word) => /\bsleep\b/.test(word)) ? program('sleep', found.version, { size: found.size, cpu: [0, 0], mem: [1, 1, 0] }) : found
}

function lookUp(host: string, repo: string, tag: string): Program | null {
  if (host === SHOP.registry) {
    if (!API_TAGS.includes(tag)) return null
    if (repo === 'api') return program('api', tag, { size: 48_211_562, port: SHOP.ports.api, boot: 2, needs: tag === '1.5.0' ? ['PAYMENT_URL'] : [], flaky: tag === '1.5.2', cpu: [2, 2], mem: [60, 140, 1] })
    if (repo === 'web') return program('web', tag, { size: 23_184_711, port: 80, cpu: [1, 0.2], mem: [5, 9, 0.02] })
    return repo === 'worker' ? program('worker', tag, { size: 47_902_118, cpu: [2, 0], mem: [44, 52, 0] }) : null
  }
  if (host !== 'docker.io') return null
  if (repo === 'library/nginx') return /^(latest|stable|mainline|(stable-|mainline-)?alpine|1|1\.(2\d|3[01])(\.\d+)?(-alpine)?)$/.test(tag) ? program('nginx', '1.30', { size: 68_863_310, port: 80, mem: [5, 8, 0.02], cpu: [1, 0.2] }) : null
  if (repo === 'library/redis') return /^(latest|alpine|[78](\.\d+){0,2}(-alpine)?)$/.test(tag) ? program('redis', '8', { size: 31_142_707, port: 6379, cpu: [3, 0], mem: [6, 9, 0] }) : null
  if (repo === 'library/busybox') return program('shell', tag, { size: 2_211_340, ends: 0 })
  return null
}

/** Сколько мс узел качает образ. */
export const pullTime = (image: string, node: string) => 1_000 + (fnv(image + node) % 1_900)

/** Конец строки «Failed to pull image»; null - образ на месте. */
export function pullError(image: string): string | null {
  const { host, repo, tag } = splitImage(image)
  if (lookUp(host, repo, tag)) return null
  const full = `${host}/${repo}:${tag}`
  const failed = `failed to pull and unpack image "${full}": failed to resolve reference "${full}"`
  if (host === SHOP.registry || /^library\/(nginx|redis)$/.test(repo)) return `rpc error: code = NotFound desc = ${failed}: ${full}: not found`
  if (host !== 'docker.io') return `rpc error: code = Unknown desc = ${failed}: failed to do request: Head "https://${host}/v2/${repo}/manifests/${tag}": dial tcp: lookup ${host}: no such host`
  return `тренажёр: здесь можно скачать только образы магазина, nginx, redis и busybox`
}

const clock = (at: number) => {
  const { year, month, day, hours, minutes, seconds, monthNumber } = parts(at)
  return { python: `${two(day)}/${month}/${year} ${two(hours)}:${two(minutes)}:${two(seconds)}`, nginx: `${two(day)}/${month}/${year}:${two(hours)}:${two(minutes)}:${two(seconds)} +0000`, error: `${year}/${two(monthNumber)}/${two(day)} ${two(hours)}:${two(minutes)}:${two(seconds)}` }
}

/** Первые строки журнала. */
export function hello({ kind, version }: Program, at: number): string[] {
  if (kind === 'api') return [`shop-api ${version} слушает 0.0.0.0:8080`]
  if (kind === 'worker') return ['shop-worker ждёт заказы']
  if (kind === 'web' || kind === 'nginx') return ['/docker-entrypoint.sh: Configuration complete; ready for start up', `${clock(at).error} [notice] 1#1: start worker processes`]
  return kind === 'redis' ? ['1:M * Ready to accept connections tcp'] : []
}

/** Последние слова программы, которой не дали переменную. */
export const lastWords = (name: string) => ['Traceback (most recent call last):', '  File "/app/app.py", line 11, in <module>', `    ${name} = os.environ["${name}"]`, `KeyError: '${name}'`]

/** Строка журнала о запросе покупателя. */
export const accessLine = ({ kind }: Program, at: number, path: string, status: number) =>
  kind === 'api' ? `10.244.0.6 - - [${clock(at).python}] "GET ${path} HTTP/1.1" ${status} -` : `10.244.0.6 - - [${clock(at).nginx}] "GET ${path} HTTP/1.1" ${status} 312 "-" "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" "198.51.100.77"`

export interface Reply {
  status: number
  body: string
  /** Что программа записала в журнал, кроме самого запроса. */
  log: string[]
}

/** Ответ программы. unlucky - этому запросу не повезло: важно только для версии с ошибкой. */
export function reply({ kind, version, flaky }: Program, path: string, method = 'GET', unlucky = false): Reply {
  const [clean = '/'] = path.split('?')
  const say = (status: number, body: string, log: string[] = []): Reply => ({ status, body, log })
  if (kind === 'web') return clean === '/' || clean === '/index.html' ? say(200, INDEX_HTML) : say(404, '<html>\n<head><title>404 Not Found</title></head>\n<body>\n<center><h1>404 Not Found</h1></center>\n</body>\n</html>\n')
  if (kind === 'nginx') return clean === '/' ? say(200, '<!DOCTYPE html>\n<html>\n<head>\n<title>Welcome to nginx!</title>\n</head>\n<body>\n<h1>Welcome to nginx!</h1>\n</body>\n</html>\n') : say(404, '<html>\n<head><title>404 Not Found</title></head>\n</html>\n')
  if (clean === '/healthz' || clean === '/readyz') return say(200, 'ok')
  if (flaky && unlucky) return say(500, '{"error":"internal server error"}', [`ERROR ${method} ${clean} 500`, "TypeError: unsupported operand type(s) for *: 'NoneType' and 'float'"])
  const { status, body, log } = answerApi({ version, dbError: null, diskFull: false, orders: SHOP.orders }, method, clean)
  return say(status, body, log)
}
