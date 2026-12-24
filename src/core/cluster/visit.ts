import { SHOP } from '@/core/shell/shop'
import { isAlive, matches, nodeOf } from './draft'
import { programOf, reply, type Reply } from './images'
import type { Cluster, KubeVisit, Pod, Service } from './types'

/** Дорога запроса: вход, Service, под. Одна и та же для покупателя, для curl из пода и для счёта нагрузки. */

export interface Endpoint {
  pod: Pod
  port: number
}

/** Все поды, которые Service нашёл по меткам, вместе с неготовыми. */
export const endpointsOf = (c: Cluster, service: Service): Endpoint[] =>
  c.pods.flatMap((pod) => {
    if (pod.ip === null || pod.deletedAt !== null || !matches(pod.labels, service.selector)) return []
    const port = service.targetName === undefined ? service.targetPort : pod.spec.portName === service.targetName ? pod.spec.port : null
    return port === null ? [] : [{ pod, port }]
  })
/** Те, кому Service отдаёт запросы. */
export const readyOf = (c: Cluster, service: Service) => endpointsOf(c, service).filter(({ pod }) => pod.ready)

const fraction = (value: number) => value - Math.floor(value)
/** Номер запроса: он растёт со временем и со счётчиком seq. Чтобы спросить кластер много раз подряд, достаточно сдвинуть seq. */
const turnOf = (c: Cluster) => c.seq + Math.floor(c.now / 1000)
/** Шаг золотого сечения обходит всех поровну, как бы далеко ни стояли друг от друга запросы. */
const pick = <T,>(list: T[], turn: number) => list[Math.floor(fraction(turn * 0.6180339887498949) * list.length)]!
/** Ровно каждый третий, но не по порядку: иначе ошибки доставались бы одному и тому же поду. */
const unlucky = (turn: number) => fraction(turn * 0.41421356237309503) < 1 / 3

/** Запрос прямо в под. refused - порт никто не слушает, timeout - сервер молчит. */
export function askPod(c: Cluster, pod: Pod, port: number, path: string, method = 'GET'): Reply | 'refused' | 'timeout' {
  const node = nodeOf(c, pod)
  if (!node || !isAlive(c, node)) return 'timeout'
  const program = programOf(pod.spec)
  if (!program || !pod.running || program.port !== port || c.now - (pod.startedAt ?? c.now) < program.boot * 1000) return 'refused'
  return reply(program, path, method, unlucky(turnOf(c)))
}

/** Запрос на адрес сервиса изнутри кластера. */
export function askService(c: Cluster, service: Service, path: string, method = 'GET'): { pod: Pod | null; answer: Reply | 'refused' | 'timeout' } {
  const ready = readyOf(c, service)
  if (ready.length === 0) return { pod: null, answer: 'refused' }
  const { pod, port } = pick(ready, turnOf(c))
  return { pod, answer: askPod(c, pod, port, path, method) }
}

const covers = (rule: string, path: string) => rule === '/' || path === rule || path.startsWith(`${rule.replace(/\/$/, '')}/`)
/** Правило входа для магазина: из подходящих побеждает самое длинное. */
const ruleFor = (c: Cluster, path: string) =>
  c.ingresses
    .filter(({ host }) => host === '' || host === SHOP.domain)
    .flatMap(({ rules }) => rules)
    .filter((rule) => covers(rule.path, path))
    .sort((a, b) => b.path.length - a.path.length)[0]

/** Дорога покупателя и текст ответа. Если до программы не дошло, отвечает вход: он говорит словами Traefik. */
export function travel(c: Cluster, path: string, method = 'GET'): { visit: KubeVisit; body: string } {
  const stop = (status: KubeVisit['status'], at: KubeVisit['stop'], note: string, pod: Pod | null = null, body = status === null ? '' : DOOR_SAYS[status] ?? '') => ({ visit: { status, pod: pod?.name ?? null, stop: at, note }, body })
  if (c.ingresses.length === 0) return stop(null, 'ingress', 'входа с улицы нет: ни одного Ingress')
  const rule = ruleFor(c, path)
  if (!rule) return stop(404, 'ingress', `вход не знает, куда вести ${SHOP.domain}${path}`)
  const service = c.services.find((item) => item.name === rule.service)
  if (!service) return stop(503, 'service', `вход ведёт к сервису ${rule.service}, а такого нет`)
  if (service.port !== rule.port) return stop(503, 'service', `у сервиса ${service.name} нет порта ${rule.port}`)
  const label = Object.entries(service.selector).map((pair) => pair.join('='))
  const { pod, answer } = askService(c, service, path, method)
  if (!pod) return stop(503, 'service', endpointsOf(c, service).length > 0 ? 'поды есть, но ни один не готов' : `нет подов с меткой ${label.join(', ') || 'из пустого selector'}`)
  if (answer === 'timeout') return stop(null, 'pod', `сервер ${pod.node} молчит`, pod)
  if (answer === 'refused') return stop(502, 'pod', 'под принял запрос, а программа внутри этот порт не слушает', pod)
  if (answer.status >= 500) return stop(500, 'pod', 'программа ответила ошибкой', pod, answer.body)
  return answer.status === 404 ? stop(404, 'pod', 'такой страницы у программы нет', pod, answer.body) : stop(200, null, 'ответил', pod, answer.body)
}
const DOOR_SAYS: Partial<Record<number, string>> = { 404: '404 page not found\n', 502: 'Bad Gateway', 503: 'no available server\n' }

/** Что получит покупатель. Без path он открывает каталог. */
export const visitKube = (c: Cluster, path = '/api/products'): KubeVisit => travel(c, path).visit

/** Сколько запросов в секунду достаётся каждому поду. */
export function traffic(c: Cluster): Map<string, number> {
  const share = new Map<string, number>()
  const behind = new Set(c.ingresses.filter(({ host }) => host === '' || host === SHOP.domain).flatMap(({ rules }) => rules.map((rule) => rule.service)))
  for (const service of c.services) {
    if (!behind.has(service.name)) continue
    const ready = readyOf(c, service)
    for (const { pod } of ready) share.set(pod.name, (share.get(pod.name) ?? 0) + c.load / ready.length)
  }
  return share
}
